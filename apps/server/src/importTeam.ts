import type { Db } from '@broto/db'
import { AttachmentTable } from '@broto/db/skillAttachments'
import {
  nomeDeHabilidade,
  permissoesDaPessoa,
  proxima,
  routineLimit,
  routineLimitAfterEdit,
  teachesManager,
  valida,
} from '@broto/engine'
import {
  type Agent,
  appearanceValidate,
  automaticAppearance,
  automaticExpression,
  type Conversation,
  editsManagerPrompt,
  filterAttachments,
  fits,
  type Id,
  type ItemType,
  ofMarkdown,
  ofSkillMd,
  PACKAGE_LIMITS,
  type PackageAccesses,
  type Provider,
  print,
  type SkillAttachment,
  subagentModel,
  type TeamPackage,
  type TeamPlanItem,
  type Workspace,
  withoutSecret,
} from '@broto/types'

export interface DepsImport {
  db: Db
  direta: (wsId: Id, personId: Id, agent: Agent) => Conversation
  avisa: (wsId: Id, notice: never) => void
  agentAccess: (ws: Workspace, personId: Id, agent: Agent) => AgentAccess
}

export interface AgentAccess {
  usable: boolean
  maintains: (item: { createdBy?: Id }) => boolean
}

export interface ImportRequest {
  pacote: TeamPackage
  escolha?: string[] | undefined
  cerebro?: { provedor: Provider; modelo: string } | undefined
}

const ALL_OTHER_APPS_CHANNEL = 'general'

const keyOf = (type: ItemType, key: string) => `${type}:${key}`

function freeName(base: string, used: Set<string>) {
  const clean = base.trim().slice(0, 60) || 'Agente'
  if (!used.has(clean.toLowerCase())) return clean
  for (let i = 2; ; i++) {
    const n = `${clean.slice(0, 56)} ${i}`
    if (!used.has(n.toLowerCase())) return n
  }
}

interface ItemData {
  nome?: string
  titulo?: string
  descricao?: string
  instrucao?: string
  funcao?: string
  instrucoes?: string
  impressao?: string
  cor?: string | null
  chapeu?: string | null
  expressao?: string | null
  donos?: string[]
  agentes?: { chave: string; sempre: boolean }[]
  quando?: string
  agente?: string | null
  canal?: string | null
  em?: number
  texto?: string
  acessos?: PackageAccesses
  modeloDaOrigem?: string
  anexos?: SkillAttachment[]
  sempre?: boolean
}

interface Previsto {
  item: TeamPlanItem
  dados: ItemData
}

export function plan(deps: DepsImport, ws: Workspace, personId: Id, p: ImportRequest) {
  return build(deps, ws, personId, p).map((x) => x.item)
}

function build(deps: DepsImport, ws: Workspace, personId: Id, request: ImportRequest): Previsto[] {
  const { db } = deps
  const p = request.pacote
  const wants = request.escolha ? new Set(request.escolha) : null
  const chosen = (type: ItemType, key: string) => !wants || wants.has(keyOf(type, key))
  const already = db.imported(ws.id, personId, p.origem.app, p.origem.ref)
  const exist = (type: ItemType, key: string, alive: (id: Id) => boolean) => {
    const r = already.get(keyOf(type, key))
    return r && alive(r.alvoId) ? r : null
  }
  const output: Previsto[] = []
  const seen = new Set<string>()
  const repetido = (type: ItemType, key: string) => {
    const k = keyOf(type, key)
    if (seen.has(k)) return true
    seen.add(k)
    return false
  }

  const setsUp = permissoesDaPessoa(db, ws, personId).has('workspace.ajustes')

  const skillOwners = new Map<string, string[]>()
  const existingAgents = new Map<string, Id>()
  const locked = (agentId: Id | null) => !setsUp && teachesManager(db, ws, agentId)
  const refused = (agentId: Id, item: { createdBy?: Id } | null) => {
    const agent = db.agent(agentId)
    if (!agent) return false
    const access = deps.agentAccess(ws, personId, agent)
    return !access.usable || (item !== null && !access.maintains(item))
  }
  for (const a of p.agentes)
    if (chosen('agente', a.chave))
      for (const h of a.habilidades) skillOwners.set(h, [...(skillOwners.get(h) ?? []), a.chave])
  for (const h of p.habilidades) {
    if (!chosen('habilidade', h.chave)) continue
    const base: TeamPlanItem = { tipo: 'habilidade', chave: h.chave, rotulo: h.chave, acao: 'criar' }
    if (repetido('habilidade', h.chave)) {
      output.push({ item: { ...base, acao: 'pular', motivo: 'repetido' }, dados: {} })
      continue
    }
    let read: ReturnType<typeof ofSkillMd>
    try {
      read = ofSkillMd(h.markdown)
    } catch {
      output.push({ item: { ...base, acao: 'pular', motivo: 'habilidade_invalida' }, dados: {} })
      continue
    }
    const name = nomeDeHabilidade(read.nome)
    const clean = withoutSecret(read.instrucao)
    const attachments = filterAttachments(h.anexos ?? []).aceitos
    const data = {
      nome: name,
      titulo: read.titulo,
      descricao: read.descricao,
      instrucao: clean.texto,
      ...(attachments.length ? { anexos: attachments } : {}),
    }
    const item: TeamPlanItem = {
      ...base,
      rotulo: attachments.length ? `/${name} (+${attachments.length} arquivos)` : `/${name}`,
      ...(clean.oculto ? { segredoOculto: true } : {}),
    }
    const before = exist('habilidade', h.chave, (id) => Boolean(db.skill(id)))
    const imp = print(data)
    if (before?.impressao !== imp && locked(before ? (db.skill(before.alvoId)?.agenteId ?? null) : null)) {
      output.push({ item: { ...item, acao: 'pular', motivo: 'sem_ajustes' }, dados: data })
    } else if (before) {
      output.push({
        item: { ...item, acao: before.impressao === imp ? 'igual' : 'atualizar', alvoId: before.alvoId },
        dados: data,
      })
    } else if (db.skillByName(ws.id, name, true)) {
      output.push({ item: { ...item, acao: 'pular', motivo: 'existe' }, dados: data })
    } else output.push({ item, dados: data })
  }

  const used = new Set(db.agents(ws.id).map((a) => a.nome.toLowerCase()))
  const incomingAgents = new Set<string>()
  for (const a of p.agentes) {
    if (!chosen('agente', a.chave)) continue
    const base: TeamPlanItem = { tipo: 'agente', chave: a.chave, rotulo: a.nome, acao: 'criar' }
    if (repetido('agente', a.chave)) {
      output.push({ item: { ...base, acao: 'pular', motivo: 'repetido' }, dados: {} })
      continue
    }
    const instr = fits(a.instrucoes, PACKAGE_LIMITS.instrucoes)
    const clean = withoutSecret(instr.texto)
    const fn = fits(a.funcao.trim(), 120)
    const cortado = [...(instr.cortou ? ['instructions'] : []), ...(fn.cortou ? ['role'] : [])]
    const content = {
      funcao: fn.texto,
      instrucoes: clean.texto,
      ...(a.acessos && Object.keys(a.acessos).length ? { acessos: a.acessos } : {}),
      ...(a.modelo ? { modeloDaOrigem: a.modelo } : {}),
    }
    const imp = print(content)
    const marks = {
      ...(cortado.length ? { cortado } : {}),
      ...(clean.oculto ? { segredoOculto: true } : {}),
    }
    const before = exist('agente', a.chave, (id) => {
      const x = db.agent(id)
      return Boolean(x && !x.arquivado)
    })
    if (before) {
      const current = db.agent(before.alvoId) as Agent
      if (!setsUp && editsManagerPrompt(current, content, ws.ajustes.principalId ?? null)) {
        output.push({
          item: { ...base, rotulo: current.nome, acao: 'pular', motivo: 'sem_ajustes' },
          dados: {},
        })
        continue
      }
      output.push({
        item: {
          ...base,
          rotulo: current.nome,
          acao: before.impressao === imp ? 'igual' : 'atualizar',
          alvoId: before.alvoId,
          ...marks,
        },
        dados: { ...content, impressao: imp },
      })
    } else {
      const name = freeName(a.nome, used)
      used.add(name.toLowerCase())
      output.push({
        item: { ...base, ...(name !== a.nome.trim() ? { renomeado: name } : {}), ...marks },
        dados: { ...content, nome: name, impressao: imp, ...appearanceValidate(a) },
      })
    }
    incomingAgents.add(a.chave)
    if (before) existingAgents.set(a.chave, before.alvoId)
  }

  const incomingChannels = new Set<string>()
  const channelsHere = db.channels(ws.id)
  for (const c of p.canais) {
    if (!chosen('canal', c.chave)) continue
    const raw = c.nome.replace(/^#/, '').trim().toLowerCase().replace(/\s+/g, '-').slice(0, 80) || 'canal'
    const portuguese = channelsHere.some((x) => x.nome === 'geral')
    const name = raw === ALL_OTHER_APPS_CHANNEL && portuguese ? 'geral' : raw
    const base: TeamPlanItem = { tipo: 'canal', chave: c.chave, rotulo: `#${name}`, acao: 'criar' }
    if (repetido('canal', c.chave)) {
      output.push({ item: { ...base, acao: 'pular', motivo: 'repetido' }, dados: {} })
      continue
    }
    const agents = c.agentes.filter((x) => incomingAgents.has(x.chave))
    const desc = withoutSecret(fits(c.descricao, 500).texto)
    const data = { nome: name, descricao: desc.texto, agentes: agents }
    const imp = print({ agentes: agents })
    const before = exist('canal', c.chave, (id) => Boolean(db.conversation(id)))
    const sameName = channelsHere.find((x) => x.nome.toLowerCase() === name && !x.arquivada)
    if (before)
      output.push({
        item: {
          ...base,
          acao: before.impressao === imp ? 'igual' : 'atualizar',
          alvoId: before.alvoId,
          ...(before.adotado ? { adotado: true } : {}),
        },
        dados: { ...data, impressao: imp },
      })
    else if (sameName)
      output.push({
        item: { ...base, acao: 'atualizar', adotado: true, alvoId: sameName.id },
        dados: { ...data, impressao: imp },
      })
    else if (channelsHere.some((x) => x.nome.toLowerCase() === name))
      output.push({ item: { ...base, acao: 'pular', motivo: 'existe' }, dados: data })
    else
      output.push({
        item: { ...base, ...(desc.oculto ? { segredoOculto: true } : {}) },
        dados: { ...data, impressao: imp },
      })
    if (output.at(-1)?.item.acao !== 'pular') incomingChannels.add(c.chave)
  }

  for (const r of p.rotinas) {
    if (!chosen('rotina', r.chave)) continue
    const base: TeamPlanItem = {
      tipo: 'rotina',
      chave: r.chave,
      rotulo: r.nome,
      acao: 'criar',
      desligada: true,
    }
    if (repetido('rotina', r.chave)) {
      output.push({ item: { ...base, acao: 'pular', motivo: 'repetido' }, dados: {} })
      continue
    }
    if (!incomingAgents.has(r.agente)) {
      output.push({ item: { ...base, acao: 'pular', motivo: 'agente_fora' }, dados: {} })
      continue
    }
    if (r.canal && !incomingChannels.has(r.canal)) {
      output.push({ item: { ...base, acao: 'pular', motivo: 'canal_fora' }, dados: {} })
      continue
    }
    const once = r.quando === 'once'
    const whenIn = once && r.em ? Date.parse(r.em) : Number.NaN
    const calendarOk =
      r.quando === 'webhook' || (once ? whenIn > Date.now() : r.quando !== '' && valida(r.quando) === null)
    if (!calendarOk) {
      output.push({ item: { ...base, acao: 'pular', motivo: 'agenda_invalida' }, dados: {} })
      continue
    }
    const instr = fits(r.instrucao, PACKAGE_LIMITS.instrucaoRotina)
    const clean = withoutSecret(instr.texto)
    const name = r.nome.trim().slice(0, 120) || 'Rotina importada'
    const data = {
      nome: name,
      quando: r.quando,
      instrucao: clean.texto,
      agente: r.agente,
      canal: r.canal,
      ...(once ? { em: whenIn } : {}),
    }
    const imp = print(data)
    const marks = {
      ...(instr.cortou ? { cortado: ['instruction'] } : {}),
      ...(clean.oculto ? { segredoOculto: true } : {}),
    }
    const before = exist('rotina', r.chave, (id) => Boolean(db.routine(id)))
    const current = before ? db.routine(before.alvoId) : null
    const target = current?.agenteId ?? existingAgents.get(r.agente)
    const changes = before?.impressao !== imp
    if (changes && target && locked(target)) {
      output.push({ item: { ...base, rotulo: name, acao: 'pular', motivo: 'sem_ajustes' }, dados: {} })
    } else if (changes && target && refused(target, current)) {
      output.push({ item: { ...base, rotulo: name, acao: 'pular', motivo: 'sem_acesso' }, dados: {} })
    } else if (before) {
      const equal = before.impressao === imp
      output.push({
        item: {
          ...base,
          rotulo: name,
          acao: equal ? 'igual' : 'atualizar',
          alvoId: before.alvoId,
          desligada: !db.routine(before.alvoId)?.ativa,
          ...marks,
        },
        dados: { ...data, impressao: imp },
      })
    } else output.push({ item: { ...base, rotulo: name, ...marks }, dados: { ...data, impressao: imp } })
  }

  for (const m of p.memorias) {
    if (!chosen('memoria', m.chave)) continue
    const title = (m.titulo ?? '').trim()
    const label = (title || m.texto).replace(/\s+/g, ' ').slice(0, 80)
    const base: TeamPlanItem = { tipo: 'memoria', chave: m.chave, rotulo: label, acao: 'criar' }
    if (repetido('memoria', m.chave)) {
      output.push({ item: { ...base, acao: 'pular', motivo: 'repetido' }, dados: {} })
      continue
    }
    if (m.agente && !incomingAgents.has(m.agente)) {
      output.push({ item: { ...base, acao: 'pular', motivo: 'agente_fora' }, dados: {} })
      continue
    }
    const body = fits(m.texto, PACKAGE_LIMITS.memoria)
    const clean = withoutSecret(body.texto)
    const data = {
      agente: m.agente,
      titulo: title,
      texto: clean.texto,
      ...(m.sempre ? { sempre: true } : {}),
    }
    const imp = print(data)
    const marks = {
      ...(body.cortou ? { cortado: ['texto'] } : {}),
      ...(clean.oculto ? { segredoOculto: true } : {}),
    }
    const before = exist('memoria', m.chave, (id) =>
      m.agente ? Boolean(db.memory(id)) : Boolean(db.page(id)),
    )
    const current = before && m.agente ? db.memory(before.alvoId) : null
    const target = m.agente ? (current?.agenteId ?? existingAgents.get(m.agente)) : undefined
    const changes = before?.impressao !== imp
    if (changes && target && locked(target))
      output.push({ item: { ...base, acao: 'pular', motivo: 'sem_ajustes' }, dados: {} })
    else if (changes && target && refused(target, current))
      output.push({ item: { ...base, acao: 'pular', motivo: 'sem_acesso' }, dados: {} })
    else if (before)
      output.push({
        item: {
          ...base,
          acao: before.impressao === imp ? 'igual' : 'atualizar',
          alvoId: before.alvoId,
          ...marks,
        },
        dados: { ...data, impressao: imp },
      })
    else output.push({ item: { ...base, ...marks }, dados: { ...data, impressao: imp } })
  }
  return output.map((x) =>
    x.item.tipo === 'habilidade'
      ? { ...x, dados: { ...x.dados, donos: skillOwners.get(x.item.chave) ?? [] } }
      : x,
  )
}

export function importedBrain(db: Db, ws: Workspace, request?: { provedor: Provider; modelo: string }) {
  if (request) return request
  if (ws.ajustes.cerebroPadrao) return ws.ajustes.cerebroPadrao
  const main = ws.ajustes.principalId ? db.agent(ws.ajustes.principalId) : null
  if (main) return { provedor: main.provedor, modelo: main.modelo }
  return { provedor: 'demo' as Provider, modelo: 'demo' }
}

export function apply(deps: DepsImport, ws: Workspace, personId: Id, request: ImportRequest) {
  const { db } = deps
  const notify = deps.avisa as (wsId: Id, notice: Record<string, unknown>) => void
  const p = request.pacote
  const previstos = build(deps, ws, personId, request)
  const brain = importedBrain(db, ws, request.cerebro)
  const mark = (item: TeamPlanItem, targetId: Id, imp: string, adotado = false) =>
    db.importedMark({
      workspaceId: ws.id,
      pessoaId: personId,
      app: p.origem.app,
      ref: p.origem.ref,
      tipo: item.tipo,
      chave: item.chave,
      alvoId: targetId,
      impressao: imp,
      adotado,
    })
  const agentOf = new Map<string, Id>()
  const channelOf = new Map<string, Id>()
  const skills: { id: Id; donos: string[] }[] = []
  for (const x of previstos)
    if (x.item.alvoId && x.item.tipo === 'agente') agentOf.set(x.item.chave, x.item.alvoId)
    else if (x.item.alvoId && x.item.tipo === 'canal') channelOf.set(x.item.chave, x.item.alvoId)
  const done: TeamPlanItem[] = []
  for (const { item, dados } of previstos) {
    if (item.acao === 'pular' || item.acao === 'igual') {
      done.push(item)
      continue
    }
    const d = dados
    const t = (v?: string | null) => v ?? ''
    try {
      if (item.tipo === 'habilidade') {
        const imp = print({
          nome: t(d.nome),
          titulo: t(d.titulo),
          descricao: d.descricao,
          instrucao: t(d.instrucao),
          ...(d.anexos?.length ? { anexos: d.anexos } : {}),
        })
        let id = item.alvoId
        if (id) db.updateSkill(id, { titulo: t(d.titulo), descricao: d.descricao, instrucao: d.instrucao })
        else
          id = db.createSkill({
            workspaceId: ws.id,
            nome: t(d.nome),
            titulo: t(d.titulo),
            descricao: d.descricao,
            instrucao: t(d.instrucao),
          }).id
        new AttachmentTable(db).swap(id, d.anexos ?? [])
        mark(item, id, imp)
        skills.push({ id, donos: d.donos as unknown as string[] })
        const h = db.skill(id)
        if (h) notify(ws.id, { tipo: 'habilidade', habilidade: h })
        done.push({ ...item, alvoId: id })
      } else if (item.tipo === 'agente') {
        let a: Agent
        const model = subagentModel(d.modeloDaOrigem, brain.provedor) ?? brain.modelo
        if (item.alvoId) {
          const current = db.agent(item.alvoId) as Agent
          a = db.updateAgent(item.alvoId, {
            funcao: d.funcao,
            instrucoes: d.instrucoes,
            ...(d.acessos ? { acessos: { ...current.acessos, ...d.acessos } } : {}),
          }) as Agent
        } else {
          const other = db.agents(ws.id)
          const auto = automaticAppearance(other.map((x) => ({ chapeu: x.chapeu, cor: x.cor })))
          a = db.createAgent(ws.id, {
            nome: t(d.nome),
            funcao: d.funcao,
            instrucoes: d.instrucoes,
            cor: (d.cor as string | null) ?? auto.cor,
            chapeu: (d.chapeu as string | null) ?? auto.chapeu,
            expressao: (d.expressao as string | null) ?? automaticExpression(other.map((x) => x.expressao)),
            provedor: brain.provedor,
            modelo: model,
            ...(d.acessos ? { acessos: d.acessos } : {}),
            responsavelId: personId,
            criadoPor: personId,
          } as Parameters<Db['createAgent']>[1])
          deps.direta(ws.id, personId, a)
        }
        mark(item, a.id, t(d.impressao))
        agentOf.set(item.chave, a.id)
        notify(ws.id, { tipo: 'agente', agente: a })
        done.push({ ...item, alvoId: a.id })
      } else if (item.tipo === 'canal') {
        const list = (d.agentes as unknown as { chave: string; sempre: boolean }[])
          .map((x) => ({ id: agentOf.get(x.chave), sempre: x.sempre }))
          .filter((x): x is { id: Id; sempre: boolean } => Boolean(x.id))
        let id = item.alvoId
        if (!id) {
          id = db.createConversation(ws.id, 'channel', t(d.nome), [{ tipo: 'person', id: personId }], {
            descricao: d.descricao,
          }).id
        }
        const c = db.conversation(id) as Conversation
        const already = new Set(db.participants(id).map((x) => `${x.tipo}:${x.id}`))
        if (!already.has(`pessoa:${personId}`) && !item.adotado)
          db.addParticipant(id, { tipo: 'person', id: personId })
        for (const x of list)
          if (!already.has(`agente:${x.id}`)) db.addParticipant(id, { tipo: 'agent', id: x.id })
        const responses = { ...(c.respostas ?? {}) }
        for (const x of list)
          if (x.sempre && !(item.adotado && already.has(`agente:${x.id}`))) responses[x.id] = 'sempre'
        db.updateConversation(id, { respostas: responses })
        mark(item, id, t(d.impressao), Boolean(item.adotado))
        channelOf.set(item.chave, id)
        notify(ws.id, { tipo: 'conversa', conversa: db.conversation(id) })
        done.push({ ...item, alvoId: id })
      } else if (item.tipo === 'rotina') {
        const agentId = agentOf.get(t(d.agente)) as Id
        const channel = d.canal as string | null
        const conversationId = channel
          ? (channelOf.get(channel) ?? null)
          : deps.direta(ws.id, personId, db.agent(agentId) as Agent).id
        const when = d.quando as string
        const webhook = when === 'webhook'
        let id = item.alvoId
        if (id) {
          const current = db.routine(id)
          db.updateRoutine(id, {
            nome: t(d.nome),
            instrucao: t(d.instrucao),
            ...(current
              ? routineLimitAfterEdit(db, ws, personId, current, {
                  instrucao: t(d.instrucao),
                  ...(webhook ? {} : { quando: when }),
                })
              : {}),
            ...(webhook ? {} : { quando: when }),
            ...(current?.ativa && !webhook && when !== 'once'
              ? { proximaEm: proxima(when, Date.now(), ws.ajustes.fuso) }
              : {}),
          })
        } else {
          const r = db.createRoutine({
            workspaceId: ws.id,
            agenteId: agentId,
            nome: t(d.nome),
            quando: when,
            instrucao: t(d.instrucao),
            conversaId: conversationId,
            createdBy: personId,
            limitedTo: routineLimit(db, ws, personId, agentId),
            gatilho: webhook ? 'webhook' : 'schedule',
            token: webhook ? crypto.randomUUID().replace(/-/g, '') : null,
            proximaEm: when === 'once' ? (d.em as number) : null,
          })
          db.updateRoutine(r.id, { ativa: false })
          id = r.id
        }
        mark(item, id, t(d.impressao))
        const r = db.routine(id)
        if (r) notify(ws.id, { tipo: 'rotina', rotina: r })
        done.push({ ...item, alvoId: id })
      } else if (item.tipo === 'memoria') {
        const agent = d.agente as string | null
        const title = (d.titulo as string) || ''
        let id = item.alvoId
        if (agent) {
          const text = title ? `${title}: ${d.texto}` : (d.texto as string)
          if (id) db.updateMemory(id, { texto: text })
          else
            id = db.createMemory({
              workspaceId: ws.id,
              agenteId: agentOf.get(agent) as Id,
              texto: text,
              origem: 'person',
              createdBy: personId,
            }).id
        } else {
          const n = ofMarkdown(
            `importado/${title || item.chave}.md`,
            `# ${title || 'Nota importada'}\n\n${d.texto}`,
            ws.ajustes.cerebro,
          )
          const pageData = {
            titulo: n.titulo.slice(0, 120),
            resumo: n.resumo.slice(0, 200),
            corpo: n.corpo.slice(0, 60_000),
            tipo: n.tipo,
            tags: n.tags.slice(0, 20),
            ...(d.sempre === true ? { sempre: true } : {}),
          }
          if (id) db.updatePage(id, { ...pageData, editorTipo: 'person', editorId: personId })
          else {
            const slug = db.pageBySlug(ws.id, n.slug) ? `${n.slug}-${item.chave.slice(0, 8)}` : n.slug
            id = db.createPage({
              workspaceId: ws.id,
              slug,
              ...pageData,
              autorTipo: 'person',
              autorId: personId,
            }).id
          }
        }
        mark(item, id as Id, t(d.impressao))
        done.push({ ...item, alvoId: id as Id })
      }
    } catch {
      done.push({ ...item, acao: 'pular', motivo: 'falhou' })
    }
  }
  const setsUp = permissoesDaPessoa(db, ws, personId).has('workspace.ajustes')
  for (const h of skills) {
    const owners = h.donos.map((k) => agentOf.get(k)).filter(Boolean) as Id[]
    const [owner, ...others] = owners
    if (owner && !others.length && (setsUp || !teachesManager(db, ws, owner)))
      db.updateSkill(h.id, { agenteId: owner })
  }
  db.register({
    workspaceId: ws.id,
    tipo: 'time.importado',
    atorTipo: 'person',
    atorId: personId,
    resumo: `Imported a team: ${done.filter((i) => i.acao === 'criar').length} created, ${done.filter((i) => i.acao === 'atualizar').length} updated`,
    dados: { app: p.origem.app, contagem: count(done) },
  })
  return done
}

export function count(items: TeamPlanItem[]) {
  const c: Record<string, number> = {}
  for (const i of items) c[i.acao] = (c[i.acao] ?? 0) + 1
  return c
}
