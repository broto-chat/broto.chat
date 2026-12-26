import {
  type Agent,
  type BaseRole,
  type ChannelData,
  clearAgentData,
  clearDepartmentData,
  clearPersonData,
  clearRoleData,
  clearSettings,
  clearVaultData,
  describeItem,
  englishRole,
  FIELD_NAME,
  ITEMS_WITHOUT_ROLLBACK,
  inLanguage,
  type ManagementChange,
  type ManagementItem,
  type Part,
  type Participant,
  readableValue,
  TARGET_NAME,
  type Workspace,
} from '@broto/types'
import { coreTranslator, type TCore } from '../catalogs/core'
import { applyItem } from '../management/apply'
import { checkItem } from '../management/check'
import type { Context, Tool } from './common'
export const obj = (props: Record<string, unknown>, required: string[] = []) => ({
  type: 'object',
  properties: props,
  required: required,
})
export const str = (description: string) => ({ type: 'string', description })
export const txt = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v))

export const wsOf = (ctx: Context) => ctx.db.workspace(ctx.agente.workspaceId) as Workspace
export const inNameOf = (ctx: Context) => ctx.execucao.pessoaId ?? ctx.agente.responsavelId

export function findAgent(ctx: Context, name: string): Agent {
  const a = ctx.db.agentByName(ctx.agente.workspaceId, name.replace(/^@/, '').trim())
  if (!a || a.arquivado) {
    const names = ctx.db
      .agents(ctx.agente.workspaceId)
      .map((x) => x.nome)
      .join(', ')
    throw new Error(`there is no agent "${name}". Agents: ${names}`)
  }
  return a
}

function resolveDepartment(ctx: Context, d: Record<string, unknown>) {
  if (!('setor' in d)) return d
  const { setor, ...resto } = d
  if (setor === null || setor === '') return { ...resto, setorId: null }
  const s = ctx.db
    .departments(ctx.agente.workspaceId)
    .find((x) => x.nome.toLowerCase() === txt(setor).toLowerCase())
  if (!s) throw new Error(`there is no sector "${txt(setor)}"`)
  return { ...resto, setorId: s.id }
}

export const equal = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

function findPerson(ctx: Context, ref: string) {
  const all = ctx.db.members(ctx.agente.workspaceId)
  const p = all.find((x) => equal(x.email, ref) || equal(x.nome, ref.replace(/^@/, '')))
  if (!p) throw new Error(`there is no "${ref}" on the team. People: ${all.map((x) => x.nome).join(', ')}`)
  return p
}

function find<T extends { nome: string }>(list: T[], ref: string, o: string): T {
  const x = list.find((i) => equal(i.nome, ref))
  if (!x)
    throw new Error(`there is no ${o} "${ref}". Existing: ${list.map((i) => i.nome).join(', ') || 'none'}`)
  return x
}

const findRole = (ctx: Context, ref: string) => find(ctx.db.teamRoles(ctx.agente.workspaceId), ref, 'role')
const findDepartmentByName = (ctx: Context, ref: string) =>
  find(ctx.db.departments(ctx.agente.workspaceId), ref, 'sector')
const findVault = (ctx: Context, ref: string) => find(ctx.db.vault(ctx.agente.workspaceId), ref, 'vault item')
const findApp = (ctx: Context, ref: string) => {
  const list = ctx.db.connections(ctx.agente.workspaceId)
  return list.find((c) => equal(c.slug, ref)) ?? find(list, ref, 'app')
}
export const channelName = (v: unknown) =>
  txt(v).trim().replace(/^#/, '').toLowerCase().replace(/\s+/g, '-').slice(0, 60)

function findChannel(ctx: Context, ref: string) {
  const name = channelName(ref)
  const all = ctx.db.channels(ctx.agente.workspaceId)
  const c = all.find((x) => x.nome.toLowerCase() === name)
  if (!c)
    throw new Error(
      `there is no channel "${ref}". Channels: ${all.map((x) => `#${x.nome}`).join(', ') || 'none'}`,
    )
  return c
}

function findMember(ctx: Context, ref: string): Participant {
  const r = ref.trim()
  if (r.startsWith('@')) return { tipo: 'agent', id: findAgent(ctx, r).id }
  const person = ctx.db.members(ctx.agente.workspaceId).find((x) => equal(x.email, r) || equal(x.nome, r))
  if (person) return { tipo: 'person', id: person.id }
  return { tipo: 'agent', id: findAgent(ctx, r).id }
}

const findMachine = (ctx: Context, ref: string) =>
  find(ctx.db.machines(ctx.agente.workspaceId), ref, 'machine')

const list = (v: unknown): string[] =>
  (Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [])
    .map(txt)
    .map((x) => x.trim())
    .filter(Boolean)

function resolvePeople(ctx: Context, d: Record<string, unknown>, map: Record<string, string>) {
  const r = { ...d }
  for (const [ofOf, target] of Object.entries(map)) {
    if (!(ofOf in r)) continue
    const v = r[ofOf]
    delete r[ofOf]
    r[target] = v === null || v === '' ? null : findPerson(ctx, txt(v)).id
  }
  return r
}

function resolveMode(d: Record<string, unknown>) {
  if (!('modo_autonomia' in d)) return d
  const { modo_autonomia, ...resto } = d
  return { ...resto, autonomia: { ...((resto.autonomia as object) ?? {}), modo: modo_autonomia || null } }
}

function validAccesses(ctx: Context, item: ManagementItem, targetId: string | null) {
  if (item.tipo !== 'criar_agente' && item.tipo !== 'alterar_agente') return ''
  const a = targetId ? ctx.db.agent(targetId) : null
  if (!a) return ''
  const groups = item.tipo === 'criar_agente' ? ['commands', 'files'] : Object.keys(item.dados.acessos ?? {})
  if (!groups.length) return ''
  return ` Access of ${a.nome} now: ${groups.map((g) => `${g} ${a.acessos[g] ?? 'none'}`).join(', ')}.`
}

function changePart(m: ManagementChange, reason: string, t: TCore): Part {
  const keys = Object.keys(m.depois)
  const line = (o: Record<string, unknown> | null) =>
    !o
      ? '—'
      : keys.length === 1
        ? readableValue(o[keys[0] as string])
        : keys.map((k) => `${FIELD_NAME[k] ?? k}: ${readableValue(o[k])}`).join('\n')
  const target =
    `${TARGET_NAME[m.alvoTipo].replace(/^(o|a) /, '').replace(/ para$/, '')} ${m.alvoNome}`.trim()
  const fields = keys.map((k) => FIELD_NAME[k] ?? k).join(', ')
  return {
    tipo: 'change',
    titulo:
      m.acao === 'criar' || m.acao === 'apagar'
        ? target
        : m.alvoTipo === 'workspace'
          ? t('mudanca.doWorkspace', { campos: fields })
          : t('mudanca.de', { campos: fields, nome: m.alvoNome }),
    antes: m.acao === 'criar' ? '—' : m.acao === 'apagar' ? m.alvoNome : line(m.antes),
    depois: m.acao === 'criar' ? target : m.acao === 'apagar' ? '—' : line(m.depois),
    motivo: reason,
    mudancaId: m.id,
    ...(m.alvoTipo === 'rotina' ? { rotinaId: m.alvoId } : {}),
    ...(m.alvoTipo === 'agente' && m.acao === 'criar' ? { createdAgentId: m.alvoId } : {}),
    acao: m.acao === 'desfazer' ? 'alterar' : m.acao,
  }
}

export function apply(ctx: Context, item: ManagementItem, reason: string): string {
  if (ITEMS_WITHOUT_ROLLBACK.includes(item.tipo))
    throw new Error(
      'this deletes something with no way back; I do not do it directly. Use propose_changes for a person to apply it with the button',
    )
  const ws = wsOf(ctx)
  const person = inNameOf(ctx)
  checkItem(ctx.db, ws, item, person)
  const m = applyItem(
    ctx.db,
    ws,
    item,
    { tipo: 'agent', id: ctx.agente.id, emNomeDe: person, execucaoId: ctx.execucao.id, motivo: reason },
    ctx.avisa,
    ctx.ganchos ?? {},
  )
  const part = inLanguage(ctx.idioma ?? 'en', () => changePart(m, reason, coreTranslator(ctx.idioma).t))
  ctx.partes.push(part)
  return `Change applied: ${describeItem(item, (id) => ctx.db.agent(id)?.nome ?? '?')}.${validAccesses(ctx, item, m.alvoId)} It stays in the change history and can be undone.`
}

export function itemOf(ctx: Context, raw: Record<string, unknown>): ManagementItem {
  const type = txt(raw.tipo)
  const rawText = (raw.dados ?? raw.mudancas ?? {}) as Record<string, unknown>
  const other = newItem(ctx, type, raw, rawText)
  if (other) return other
  const data = resolveMachine(ctx, resolveMode(resolveDepartment(ctx, rawText)))
  if (type === 'criar_agente') {
    const d = clearAgentData(data)
    if (!d.nome) throw new Error('criar_agente: say the name')
    return { tipo: type, dados: { ...d, nome: d.nome } }
  }
  if (type === 'alterar_agente') {
    const a = findAgent(ctx, txt(raw.agente))
    const d = clearAgentData(data)
    if (!Object.keys(d).length) throw new Error('alterar_agente: say what to change')
    return { tipo: type, agenteId: a.id, dados: d }
  }
  if (type === 'alterar_ajustes') {
    const d = clearSettings(data)
    if (!Object.keys(d).length) throw new Error('alterar_ajustes: say what to change')
    return { tipo: type, dados: d }
  }
  if (type === 'criar_rotina') {
    const a = findAgent(ctx, txt(raw.agente))
    const name = txt(data.nome).trim()
    const when = txt(data.quando).trim()
    const instruction = txt(data.instrucao).trim()
    if (!name || !when || !instruction) throw new Error('criar_rotina: nome, quando (cron) and instrucao')
    return { tipo: type, agenteId: a.id, dados: { nome: name, quando: when, instrucao: instruction } }
  }
  throw new Error(`tipo: one of ${TYPES.join(', ')}`)
}

const TYPES: ManagementItem['tipo'][] = [
  'criar_agente',
  'alterar_agente',
  'alterar_ajustes',
  'criar_rotina',
  'convidar_pessoa',
  'alterar_pessoa',
  'remover_pessoa',
  'criar_cargo',
  'alterar_cargo',
  'apagar_cargo',
  'criar_setor',
  'alterar_setor',
  'apagar_setor',
  'alterar_cofre',
  'apagar_cofre',
  'alterar_conexao',
  'apagar_conexao',
  'alterar_maquina',
  'apagar_maquina',
  'criar_canal',
  'alterar_canal',
  'apagar_canal',
]

function resolveMachine(ctx: Context, d: Record<string, unknown>) {
  if (!('maquina' in d)) return d
  const { maquina, ...resto } = d
  return {
    ...resto,
    maquinaId: maquina === null || maquina === '' ? null : findMachine(ctx, txt(maquina)).id,
  }
}

function newItem(
  ctx: Context,
  type: string,
  raw: Record<string, unknown>,
  d: Record<string, unknown>,
): ManagementItem | null {
  const ref = (field: string) => {
    const v = txt(raw[field] ?? d[field]).trim()
    if (!v) throw new Error(`${type}: say ${field}`)
    return v
  }
  const withoutEmpty = <T extends object>(x: T, o: string): T => {
    if (!Object.keys(x).length) throw new Error(`${o}: say what to change`)
    return x
  }
  const roleNames = (v: unknown) => list(v).map((n) => findRole(ctx, n).id)
  const departmentNames = (v: unknown) => list(v).map((n) => findDepartmentByName(ctx, n).id)
  switch (type) {
    case 'convidar_pessoa': {
      const email = ref('email').toLowerCase()
      const role = englishRole(txt(d.cargo ?? raw.cargo) || 'member') as BaseRole
      if (role !== 'admin' && role !== 'member') throw new Error('invite role: admin or member')
      return { tipo: type, dados: { email, cargo: role } }
    }
    case 'alterar_pessoa': {
      const p = findPerson(ctx, ref('pessoa'))
      const { pessoa: _, papel, ...resto } = d
      const data = clearPersonData({
        ...resto,
        ...(papel !== undefined ? { cargo: papel } : {}),
        ...('cargos' in resto ? { cargos: roleNames(resto.cargos) } : {}),
        ...('setores' in resto ? { setores: departmentNames(resto.setores) } : {}),
      })
      return { tipo: type, pessoaId: p.id, alvo: p.nome, dados: withoutEmpty(data, type) }
    }
    case 'remover_pessoa': {
      const p = findPerson(ctx, ref('pessoa'))
      return { tipo: type, pessoaId: p.id, alvo: p.nome }
    }
    case 'criar_cargo': {
      const data = clearRoleData(d)
      if (!data.nome) throw new Error('criar_cargo: say the name')
      return { tipo: type, dados: { ...data, nome: data.nome } }
    }
    case 'alterar_cargo':
    case 'apagar_cargo': {
      const c = findRole(ctx, ref('cargo'))
      if (type === 'apagar_cargo') return { tipo: type, cargoId: c.id, alvo: c.nome }
      const { cargo: _, ...resto } = d
      return { tipo: type, cargoId: c.id, alvo: c.nome, dados: withoutEmpty(clearRoleData(resto), type) }
    }
    case 'criar_setor':
    case 'alterar_setor':
    case 'apagar_setor': {
      const st = type === 'criar_setor' ? null : findDepartmentByName(ctx, ref('setor'))
      if (type === 'apagar_setor' && st) return { tipo: type, setorId: st.id, alvo: st.nome }
      const { setor: _, ...resto } = d
      const data = clearDepartmentData(
        resolveMode(resolvePeople(ctx, resto, { lider: 'responsavelId', substituto: 'substitutoId' })),
      )
      if (type === 'criar_setor') {
        if (!data.nome) throw new Error('criar_setor: say the name')
        return { tipo: type, dados: { ...data, nome: data.nome } }
      }
      const s = st as NonNullable<typeof st>
      return { tipo: 'alterar_setor', setorId: s.id, alvo: s.nome, dados: withoutEmpty(data, type) }
    }
    case 'alterar_cofre':
    case 'apagar_cofre': {
      const it = findVault(ctx, ref('item'))
      if (type === 'apagar_cofre') return { tipo: type, itemId: it.id, alvo: it.nome }
      const { item: _, agentes, validade, ...resto } = d
      const data = clearVaultData({
        ...resto,
        ...(agentes !== undefined
          ? {
              agentes:
                agentes === null || txt(agentes) === 'todos'
                  ? null
                  : list(agentes).map((n) => findAgent(ctx, n).id),
            }
          : {}),
        ...(validade !== undefined
          ? { expiraEm: validade === null || validade === '' ? null : dataOf(txt(validade)) }
          : {}),
      })
      return { tipo: type, itemId: it.id, alvo: it.nome, dados: withoutEmpty(data, type) }
    }
    case 'alterar_conexao':
    case 'apagar_conexao': {
      const c = findApp(ctx, ref('app'))
      if (type === 'apagar_conexao') return { tipo: type, conexaoId: c.id, alvo: c.nome }
      const data: { nome?: string; ligada?: boolean } = {}
      if (d.nome !== undefined) {
        const n = txt(d.nome).trim().slice(0, 60)
        if (!n) throw new Error('empty name')
        data.nome = n
      }
      if (d.ligada !== undefined) data.ligada = Boolean(d.ligada)
      for (const k of Object.keys(d))
        if (!['app', 'nome', 'ligada'].includes(k))
          throw new Error(
            'for an app only the name and on/off can change; address and token only through the screen',
          )
      return { tipo: type, conexaoId: c.id, alvo: c.nome, dados: withoutEmpty(data, type) }
    }
    case 'criar_canal':
    case 'alterar_canal': {
      const data: ChannelData = {}
      const v = (k: string) => d[k] ?? raw[k]
      if (v('nome') !== undefined && txt(v('nome')).trim()) data.nome = channelName(v('nome'))
      const theme = v('tema') ?? v('descricao')
      if (theme !== undefined) data.descricao = txt(theme).trim().slice(0, 300)
      if (v('entram') !== undefined) data.entram = list(v('entram')).map((n) => findMember(ctx, n))
      if (v('saem') !== undefined) data.saem = list(v('saem')).map((n) => findMember(ctx, n))
      if (type === 'criar_canal') {
        if (!data.nome) throw new Error('criar_canal: say the name')
        if (data.saem) throw new Error('criar_canal: there is no one to remove from a new channel')
        return { tipo: type, dados: { ...data, nome: data.nome } }
      }
      const c = findChannel(ctx, ref('canal'))
      withoutEmpty(data, 'alterar_canal')
      return { tipo: type, conversaId: c.id, alvo: c.nome, dados: data }
    }
    case 'apagar_canal': {
      const c = findChannel(ctx, ref('canal'))
      return { tipo: type, conversaId: c.id, alvo: c.nome }
    }
    case 'alterar_maquina':
    case 'apagar_maquina': {
      const mq = findMachine(ctx, ref('maquina'))
      if (type === 'apagar_maquina') return { tipo: type, maquinaId: mq.id, alvo: mq.nome }
      const name = txt(d.nome).trim().slice(0, 60)
      if (!name) throw new Error('alterar_maquina: say the new name')
      return { tipo: type, maquinaId: mq.id, alvo: mq.nome, dados: { nome: name } }
    }
  }
  return null
}

function dataOf(v: string): number {
  const t = Date.parse(v)
  if (Number.isNaN(t)) throw new Error('validade: a date like 2027-03-31')
  return t
}

export const TEXT_FIELDS =
  'Fields: nome, funcao, instrucoes (the whole text, not a snippet), cor, provedor (anthropic, openai, ollama, claude-code, codex, demo), modelo, esforco (low, medium, high), setor (name; null removes), maquina (name; null removes), responsavelId, acessos ({group: none|read|write}; whoever programs or tests needs commands: write to clone, install and run tests, and broto already turns that on from the role when you do not say), modo_autonomia (tudo, escrita, arriscado, automatico, autonomo; null inherits), pausado, limiteMensal (US$ or null).'

export function manage(
  name: string,
  description: string,
  props: Record<string, unknown>,
  build: (a: Record<string, unknown>) => Record<string, unknown>,
  title: Tool['titulo'],
): Tool {
  return {
    nome: name,
    grupo: 'management',
    nivel: 'write',
    categoria: 'gestao',
    descricao: description,
    parametros: obj({ ...props, motivo: str('why (goes to the history)') }, ['acao', 'motivo']),
    risco: () => 'high',
    titulo: title,
    async executa(ctx, a) {
      return apply(ctx, itemOf(ctx, build(a)), txt(a.motivo))
    },
  }
}

export const actionIn = (a: Record<string, unknown>, map: Record<string, string>) => {
  const t = map[txt(a.acao)]
  if (!t) throw new Error(`acao: one of ${Object.keys(map).join(', ')}`)
  return t
}

export const WITHOUT_ROLLBACK =
  ' Deleting cannot be undone: I do not do it directly; send it in propose_changes for a person to apply with the button.'

export function propose(ctx: Context, title: string, because: string, items: ManagementItem[]) {
  const p = ctx.db.createProposal({
    workspaceId: ctx.agente.workspaceId,
    agenteId: ctx.agente.id,
    execucaoId: ctx.execucao.id,
    conversaId: ctx.execucao.conversaId,
    titulo: title.trim() || 'Proposal',
    porque: because,
    itens: items,
  })
  ctx.avisa({ tipo: 'proposta', proposta: p })
  ctx.partes.push({ tipo: 'proposal', propostaId: p.id })
  ctx.db.register({
    workspaceId: p.workspaceId,
    tipo: 'gestao.proposta',
    atorTipo: 'agent',
    atorId: ctx.agente.id,
    resumo: `${ctx.agente.nome} proposed: ${p.titulo} (${items.length} ${items.length === 1 ? 'change' : 'changes'})`,
    dados: { propostaId: p.id },
  })
  return `Proposal created with ${items.length} ${items.length === 1 ? 'change' : 'changes'}. It appears in the conversation for a person to apply or decline.`
}
