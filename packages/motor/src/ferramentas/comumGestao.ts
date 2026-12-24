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
  type ManagementItem,
  type Part,
  type Participant,
  readableValue,
  TARGET_NAME,
  type Workspace,
} from '@broto/tipos'
import { aplicaItem } from '../gestao/aplica'
import { confereItem } from '../gestao/confere'
import type { Contexto, Ferramenta } from './comum'
export const obj = (props: Record<string, unknown>, obrigatorios: string[] = []) => ({
  type: 'object',
  properties: props,
  required: obrigatorios,
})
export const str = (description: string) => ({ type: 'string', description })
export const txt = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v))

export const wsDe = (ctx: Contexto) => ctx.db.workspace(ctx.agente.workspaceId) as Workspace
export const emNomeDe = (ctx: Contexto) => ctx.execucao.pessoaId ?? ctx.agente.responsavelId

export function achaAgente(ctx: Contexto, nome: string): Agent {
  const a = ctx.db.agentByName(ctx.agente.workspaceId, nome.replace(/^@/, '').trim())
  if (!a || a.arquivado) {
    const nomes = ctx.db
      .agents(ctx.agente.workspaceId)
      .map((x) => x.nome)
      .join(', ')
    throw new Error(`there is no agent "${nome}". Agents: ${nomes}`)
  }
  return a
}

function resolveSetor(ctx: Contexto, d: Record<string, unknown>) {
  if (!('setor' in d)) return d
  const { setor, ...resto } = d
  if (setor === null || setor === '') return { ...resto, setorId: null }
  const s = ctx.db
    .departments(ctx.agente.workspaceId)
    .find((x) => x.nome.toLowerCase() === txt(setor).toLowerCase())
  if (!s) throw new Error(`there is no sector "${txt(setor)}"`)
  return { ...resto, setorId: s.id }
}

export const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

function achaPessoa(ctx: Contexto, ref: string) {
  const todas = ctx.db.members(ctx.agente.workspaceId)
  const p = todas.find((x) => igual(x.email, ref) || igual(x.nome, ref.replace(/^@/, '')))
  if (!p) throw new Error(`there is no "${ref}" on the team. People: ${todas.map((x) => x.nome).join(', ')}`)
  return p
}

function acha<T extends { nome: string }>(lista: T[], ref: string, o: string): T {
  const x = lista.find((i) => igual(i.nome, ref))
  if (!x)
    throw new Error(`there is no ${o} "${ref}". Existing: ${lista.map((i) => i.nome).join(', ') || 'none'}`)
  return x
}

const achaCargo = (ctx: Contexto, ref: string) => acha(ctx.db.teamRoles(ctx.agente.workspaceId), ref, 'role')
const achaSetorPorNome = (ctx: Contexto, ref: string) =>
  acha(ctx.db.departments(ctx.agente.workspaceId), ref, 'sector')
const achaCofre = (ctx: Contexto, ref: string) =>
  acha(ctx.db.vault(ctx.agente.workspaceId), ref, 'vault item')
const achaApp = (ctx: Contexto, ref: string) => {
  const lista = ctx.db.connections(ctx.agente.workspaceId)
  return lista.find((c) => igual(c.slug, ref)) ?? acha(lista, ref, 'app')
}
export const nomeCanal = (v: unknown) =>
  txt(v).trim().replace(/^#/, '').toLowerCase().replace(/\s+/g, '-').slice(0, 60)

function achaCanal(ctx: Contexto, ref: string) {
  const nome = nomeCanal(ref)
  const todos = ctx.db.channels(ctx.agente.workspaceId)
  const c = todos.find((x) => x.nome.toLowerCase() === nome)
  if (!c)
    throw new Error(
      `there is no channel "${ref}". Channels: ${todos.map((x) => `#${x.nome}`).join(', ') || 'none'}`,
    )
  return c
}

function achaMembro(ctx: Contexto, ref: string): Participant {
  const r = ref.trim()
  if (r.startsWith('@')) return { tipo: 'agent', id: achaAgente(ctx, r).id }
  const pessoa = ctx.db.members(ctx.agente.workspaceId).find((x) => igual(x.email, r) || igual(x.nome, r))
  if (pessoa) return { tipo: 'person', id: pessoa.id }
  return { tipo: 'agent', id: achaAgente(ctx, r).id }
}

const achaMaquina = (ctx: Contexto, ref: string) =>
  acha(ctx.db.machines(ctx.agente.workspaceId), ref, 'machine')

const lista = (v: unknown): string[] =>
  (Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [])
    .map(txt)
    .map((x) => x.trim())
    .filter(Boolean)

function resolvePessoas(ctx: Contexto, d: Record<string, unknown>, mapa: Record<string, string>) {
  const r = { ...d }
  for (const [de, para] of Object.entries(mapa)) {
    if (!(de in r)) continue
    const v = r[de]
    delete r[de]
    r[para] = v === null || v === '' ? null : achaPessoa(ctx, txt(v)).id
  }
  return r
}

function resolveModo(d: Record<string, unknown>) {
  if (!('modo_autonomia' in d)) return d
  const { modo_autonomia, ...resto } = d
  return { ...resto, autonomia: { ...((resto.autonomia as object) ?? {}), modo: modo_autonomia || null } }
}

function acessosValendo(ctx: Contexto, item: ManagementItem, alvoId: string | null) {
  if (item.tipo !== 'criar_agente' && item.tipo !== 'alterar_agente') return ''
  const a = alvoId ? ctx.db.agent(alvoId) : null
  if (!a) return ''
  const grupos =
    item.tipo === 'criar_agente' ? ['comandos', 'arquivos'] : Object.keys(item.dados.acessos ?? {})
  if (!grupos.length) return ''
  return ` Access of ${a.nome} now: ${grupos.map((g) => `${g} ${a.acessos[g] ?? 'none'}`).join(', ')}.`
}

export function aplica(ctx: Contexto, item: ManagementItem, motivo: string): string {
  if (ITEMS_WITHOUT_ROLLBACK.includes(item.tipo))
    throw new Error(
      'this deletes something with no way back; I do not do it directly. Use propor_mudancas for a person to apply it with the button',
    )
  const ws = wsDe(ctx)
  const pessoa = emNomeDe(ctx)
  confereItem(ctx.db, ws, item, pessoa)
  const m = aplicaItem(
    ctx.db,
    ws,
    item,
    { tipo: 'agent', id: ctx.agente.id, emNomeDe: pessoa, execucaoId: ctx.execucao.id, motivo },
    ctx.avisa,
    ctx.ganchos ?? {},
  )
  const chaves = Object.keys(m.depois)
  const linha = (o: Record<string, unknown> | null) =>
    !o
      ? '—'
      : chaves.length === 1
        ? readableValue(o[chaves[0] as string])
        : chaves.map((k) => `${FIELD_NAME[k] ?? k}: ${readableValue(o[k])}`).join('\n')
  const alvo = `${TARGET_NAME[m.alvoTipo].replace(/^(o|a) /, '').replace(/ para$/, '')} ${m.alvoNome}`.trim()
  const parte: Part = {
    tipo: 'change',
    titulo:
      m.acao === 'criar'
        ? alvo
        : m.acao === 'apagar'
          ? alvo
          : `${chaves.map((k) => FIELD_NAME[k] ?? k).join(', ')} ${m.alvoTipo === 'workspace' ? 'of the workspace' : `of ${m.alvoNome}`}`,
    antes: m.acao === 'criar' ? '—' : m.acao === 'apagar' ? m.alvoNome : linha(m.antes),
    depois: m.acao === 'criar' ? alvo : m.acao === 'apagar' ? '—' : linha(m.depois),
    motivo,
    mudancaId: m.id,
    acao: m.acao === 'desfazer' ? 'alterar' : m.acao,
  }
  ctx.partes.push(parte)
  return `Change applied: ${describeItem(item, (id) => ctx.db.agent(id)?.nome ?? '?')}.${acessosValendo(ctx, item, m.alvoId)} It stays in the change history and can be undone.`
}

export function itemDe(ctx: Contexto, bruto: Record<string, unknown>): ManagementItem {
  const tipo = txt(bruto.tipo)
  const cru = (bruto.dados ?? bruto.mudancas ?? {}) as Record<string, unknown>
  const outro = itemNovo(ctx, tipo, bruto, cru)
  if (outro) return outro
  const dados = resolveMaquina(ctx, resolveModo(resolveSetor(ctx, cru)))
  if (tipo === 'criar_agente') {
    const d = clearAgentData(dados)
    if (!d.nome) throw new Error('criar_agente: say the name')
    return { tipo, dados: { ...d, nome: d.nome } }
  }
  if (tipo === 'alterar_agente') {
    const a = achaAgente(ctx, txt(bruto.agente))
    const d = clearAgentData(dados)
    if (!Object.keys(d).length) throw new Error('alterar_agente: say what to change')
    return { tipo, agenteId: a.id, dados: d }
  }
  if (tipo === 'alterar_ajustes') {
    const d = clearSettings(dados)
    if (!Object.keys(d).length) throw new Error('alterar_ajustes: say what to change')
    return { tipo, dados: d }
  }
  if (tipo === 'criar_rotina') {
    const a = achaAgente(ctx, txt(bruto.agente))
    const nome = txt(dados.nome).trim()
    const quando = txt(dados.quando).trim()
    const instrucao = txt(dados.instrucao).trim()
    if (!nome || !quando || !instrucao) throw new Error('criar_rotina: nome, quando (cron) and instrucao')
    return { tipo, agenteId: a.id, dados: { nome, quando, instrucao } }
  }
  throw new Error(`tipo: one of ${TIPOS.join(', ')}`)
}

const TIPOS: ManagementItem['tipo'][] = [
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

function resolveMaquina(ctx: Contexto, d: Record<string, unknown>) {
  if (!('maquina' in d)) return d
  const { maquina, ...resto } = d
  return {
    ...resto,
    maquinaId: maquina === null || maquina === '' ? null : achaMaquina(ctx, txt(maquina)).id,
  }
}

function itemNovo(
  ctx: Contexto,
  tipo: string,
  bruto: Record<string, unknown>,
  d: Record<string, unknown>,
): ManagementItem | null {
  const ref = (campo: string) => {
    const v = txt(bruto[campo] ?? d[campo]).trim()
    if (!v) throw new Error(`${tipo}: say ${campo}`)
    return v
  }
  const semVazio = <T extends object>(x: T, o: string): T => {
    if (!Object.keys(x).length) throw new Error(`${o}: say what to change`)
    return x
  }
  const nomesCargos = (v: unknown) => lista(v).map((n) => achaCargo(ctx, n).id)
  const nomesSetores = (v: unknown) => lista(v).map((n) => achaSetorPorNome(ctx, n).id)
  switch (tipo) {
    case 'convidar_pessoa': {
      const email = ref('email').toLowerCase()
      const cargo = englishRole(txt(d.cargo ?? bruto.cargo) || 'member') as BaseRole
      if (cargo !== 'admin' && cargo !== 'member') throw new Error('invite role: admin or member')
      return { tipo, dados: { email, cargo } }
    }
    case 'alterar_pessoa': {
      const p = achaPessoa(ctx, ref('pessoa'))
      const { pessoa: _, papel, ...resto } = d
      const dados = clearPersonData({
        ...resto,
        ...(papel !== undefined ? { cargo: papel } : {}),
        ...('cargos' in resto ? { cargos: nomesCargos(resto.cargos) } : {}),
        ...('setores' in resto ? { setores: nomesSetores(resto.setores) } : {}),
      })
      return { tipo, pessoaId: p.id, alvo: p.nome, dados: semVazio(dados, tipo) }
    }
    case 'remover_pessoa': {
      const p = achaPessoa(ctx, ref('pessoa'))
      return { tipo, pessoaId: p.id, alvo: p.nome }
    }
    case 'criar_cargo': {
      const dados = clearRoleData(d)
      if (!dados.nome) throw new Error('criar_cargo: say the name')
      return { tipo, dados: { ...dados, nome: dados.nome } }
    }
    case 'alterar_cargo':
    case 'apagar_cargo': {
      const c = achaCargo(ctx, ref('cargo'))
      if (tipo === 'apagar_cargo') return { tipo, cargoId: c.id, alvo: c.nome }
      const { cargo: _, ...resto } = d
      return { tipo, cargoId: c.id, alvo: c.nome, dados: semVazio(clearRoleData(resto), tipo) }
    }
    case 'criar_setor':
    case 'alterar_setor':
    case 'apagar_setor': {
      const st = tipo === 'criar_setor' ? null : achaSetorPorNome(ctx, ref('setor'))
      if (tipo === 'apagar_setor' && st) return { tipo, setorId: st.id, alvo: st.nome }
      const { setor: _, ...resto } = d
      const dados = clearDepartmentData(
        resolveModo(resolvePessoas(ctx, resto, { lider: 'responsavelId', substituto: 'substitutoId' })),
      )
      if (tipo === 'criar_setor') {
        if (!dados.nome) throw new Error('criar_setor: say the name')
        return { tipo, dados: { ...dados, nome: dados.nome } }
      }
      const s = st as NonNullable<typeof st>
      return { tipo: 'alterar_setor', setorId: s.id, alvo: s.nome, dados: semVazio(dados, tipo) }
    }
    case 'alterar_cofre':
    case 'apagar_cofre': {
      const it = achaCofre(ctx, ref('item'))
      if (tipo === 'apagar_cofre') return { tipo, itemId: it.id, alvo: it.nome }
      const { item: _, agentes, validade, ...resto } = d
      const dados = clearVaultData({
        ...resto,
        ...(agentes !== undefined
          ? {
              agentes:
                agentes === null || txt(agentes) === 'todos'
                  ? null
                  : lista(agentes).map((n) => achaAgente(ctx, n).id),
            }
          : {}),
        ...(validade !== undefined
          ? { expiraEm: validade === null || validade === '' ? null : dataDe(txt(validade)) }
          : {}),
      })
      return { tipo, itemId: it.id, alvo: it.nome, dados: semVazio(dados, tipo) }
    }
    case 'alterar_conexao':
    case 'apagar_conexao': {
      const c = achaApp(ctx, ref('app'))
      if (tipo === 'apagar_conexao') return { tipo, conexaoId: c.id, alvo: c.nome }
      const dados: { nome?: string; ligada?: boolean } = {}
      if (d.nome !== undefined) {
        const n = txt(d.nome).trim().slice(0, 60)
        if (!n) throw new Error('empty name')
        dados.nome = n
      }
      if (d.ligada !== undefined) dados.ligada = Boolean(d.ligada)
      for (const k of Object.keys(d))
        if (!['app', 'nome', 'ligada'].includes(k))
          throw new Error(
            'for an app only the name and on/off can change; address and token only through the screen',
          )
      return { tipo, conexaoId: c.id, alvo: c.nome, dados: semVazio(dados, tipo) }
    }
    case 'criar_canal':
    case 'alterar_canal': {
      const dados: ChannelData = {}
      const v = (k: string) => d[k] ?? bruto[k]
      if (v('nome') !== undefined && txt(v('nome')).trim()) dados.nome = nomeCanal(v('nome'))
      const tema = v('tema') ?? v('descricao')
      if (tema !== undefined) dados.descricao = txt(tema).trim().slice(0, 300)
      if (v('entram') !== undefined) dados.entram = lista(v('entram')).map((n) => achaMembro(ctx, n))
      if (v('saem') !== undefined) dados.saem = lista(v('saem')).map((n) => achaMembro(ctx, n))
      if (tipo === 'criar_canal') {
        if (!dados.nome) throw new Error('criar_canal: say the name')
        if (dados.saem) throw new Error('criar_canal: there is no one to remove from a new channel')
        return { tipo, dados: { ...dados, nome: dados.nome } }
      }
      const c = achaCanal(ctx, ref('canal'))
      semVazio(dados, 'alterar_canal')
      return { tipo, conversaId: c.id, alvo: c.nome, dados }
    }
    case 'apagar_canal': {
      const c = achaCanal(ctx, ref('canal'))
      return { tipo, conversaId: c.id, alvo: c.nome }
    }
    case 'alterar_maquina':
    case 'apagar_maquina': {
      const mq = achaMaquina(ctx, ref('maquina'))
      if (tipo === 'apagar_maquina') return { tipo, maquinaId: mq.id, alvo: mq.nome }
      const nome = txt(d.nome).trim().slice(0, 60)
      if (!nome) throw new Error('alterar_maquina: say the new name')
      return { tipo, maquinaId: mq.id, alvo: mq.nome, dados: { nome } }
    }
  }
  return null
}

function dataDe(v: string): number {
  const t = Date.parse(v)
  if (Number.isNaN(t)) throw new Error('validade: a date like 2027-03-31')
  return t
}

export const CAMPOS_TEXTO =
  'Fields: nome, funcao, instrucoes (the whole text, not a snippet), cor, provedor (anthropic, openai, ollama, claude-code, codex, demo), modelo, esforco (baixo, medio, alto), setor (name; null removes), maquina (name; null removes), responsavelId, acessos ({group: nenhum|ler|escrever}; whoever programs or tests needs comandos: escrever to clone, install and run tests, and broto already turns that on from the role when you do not say), modo_autonomia (tudo, escrita, arriscado, automatico, autonomo; null inherits), pausado, limiteMensal (US$ or null).'

export function gerir(
  nome: string,
  descricao: string,
  props: Record<string, unknown>,
  monta: (a: Record<string, unknown>) => Record<string, unknown>,
  titulo: (a: Record<string, unknown>) => string,
): Ferramenta {
  return {
    nome,
    grupo: 'gestao',
    nivel: 'escrever',
    categoria: 'gestao',
    descricao,
    parametros: obj({ ...props, motivo: str('why (goes to the history)') }, ['acao', 'motivo']),
    risco: () => 'high',
    titulo,
    async executa(ctx, a) {
      return aplica(ctx, itemDe(ctx, monta(a)), txt(a.motivo))
    },
  }
}

export const acaoEm = (a: Record<string, unknown>, mapa: Record<string, string>) => {
  const t = mapa[txt(a.acao)]
  if (!t) throw new Error(`acao: one of ${Object.keys(mapa).join(', ')}`)
  return t
}

export const SEM_VOLTA =
  ' Deleting cannot be undone: I do not do it directly; send it in propor_mudancas for a person to apply with the button.'

export function propoe(ctx: Contexto, titulo: string, porque: string, itens: ManagementItem[]) {
  const p = ctx.db.createProposal({
    workspaceId: ctx.agente.workspaceId,
    agenteId: ctx.agente.id,
    execucaoId: ctx.execucao.id,
    conversaId: ctx.execucao.conversaId,
    titulo: titulo.trim() || 'Proposal',
    porque,
    itens,
  })
  ctx.avisa({ tipo: 'proposta', proposta: p })
  ctx.partes.push({ tipo: 'proposal', propostaId: p.id })
  ctx.db.register({
    workspaceId: p.workspaceId,
    tipo: 'gestao.proposta',
    atorTipo: 'agent',
    atorId: ctx.agente.id,
    resumo: `${ctx.agente.nome} proposed: ${p.titulo} (${itens.length} ${itens.length === 1 ? 'change' : 'changes'})`,
    dados: { propostaId: p.id },
  })
  return `Proposal created with ${itens.length} ${itens.length === 1 ? 'change' : 'changes'}. It appears in the conversation for a person to apply or decline.`
}
