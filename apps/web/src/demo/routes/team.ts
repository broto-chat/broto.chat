import {
  createCycle,
  type Department,
  limitOf,
  monthStart,
  TEAM_MODELS,
  type TeamRole,
  teamItems,
  usageSumByPerson,
} from '@broto/types'
import { addParticipant, agent, conversationForList, createDemoDepartment, register } from '../criadores'
import { applyDemo } from '../management'
import { demoOwner, demoPrice, ensure, personUsage, type RequestRecord, type ResponseRecord } from '../server'
import {
  agents,
  conversations,
  DAY,
  demoMembers,
  departments,
  eu,
  events,
  newId,
  notify,
  now,
  participants,
  people,
  RequestError,
  runs,
  teamRoles,
  ws,
} from '../state'

function applySupervisorDemo(s: Department, before: string | null) {
  for (const a of agents) {
    if (a.setorId !== s.id) continue
    let r = a.respondeA
    if (before && r === before) r = null
    if (s.supervisorId && a.id !== s.supervisorId && !createCycle(a.id, s.supervisorId, agents))
      r = s.supervisorId
    if (r !== a.respondeA) {
      a.respondeA = r
      notify({ tipo: 'agente', agente: a })
    }
  }
}

export function teamRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3, r4] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'team-templates': {
      if (m === 'GET') return [200, { names: agents.map((a) => a.nome) }]
      const model = TEAM_MODELS.find((x) => x.id === r3)
      if (!model) throw new RequestError(404, 'Template not found.')
      const choices = b.members as { template: string; name: string; role?: string }[]
      const nome = String(b.department)
      const department = departments.find((s) => s.nome.toLowerCase() === nome.toLowerCase())
      const items = teamItems(
        model,
        { nome: department?.nome ?? nome, exists: Boolean(department) },
        choices.map((x) => ({ modelo: x.template, nome: x.name, funcao: x.role })),
      )
      for (const item of items) {
        if (item.tipo === 'criar_agente') {
          const { setorNome, ...dados } = item.dados
          const departmentId = departments.find((s) => s.nome === setorNome)?.id ?? null
          applyDemo(
            { tipo: 'criar_agente', dados: { ...dados, setorId: departmentId } },
            { tipo: 'person', id: eu.id },
            null,
          )
        } else applyDemo(item, { tipo: 'person', id: eu.id }, null)
      }
      return [201, { names: choices.map((x) => x.name) }]
    }
    case 'setores': {
      if (r3 === 'ordem' && m === 'POST') {
        ;(b.ids as string[]).forEach((id, i) => {
          const s = departments.find((x) => x.id === id)
          if (s) s.ordem = i
        })
        for (const s of departments) notify({ tipo: 'setor', setor: s })
        return [200, departments]
      }
      if (!r3 && m === 'POST') {
        const nome = String(b.nome ?? '').trim()
        if (!nome) throw new RequestError(400, 'Give the sector a name.')
        if (departments.some((s) => s.nome.toLowerCase() === nome.toLowerCase()))
          throw new RequestError(409, `The sector ${nome} already exists.`)
        const s = createDemoDepartment(
          nome,
          String(b.cor ?? 'violet'),
          (b.responsavelId as string | null) ?? eu.id,
        )
        for (const id of (b.agentes as string[] | undefined) ?? []) {
          const a = agent(id)
          if (a) {
            a.setorId = s.id
            notify({ tipo: 'agente', agente: a })
          }
        }
        register('setor.criado', `Created the sector ${s.nome}`, { tipo: 'person', id: eu.id })
        notify({ tipo: 'setor', setor: s })
        return [201, s]
      }
      const s = ensure(departments.find((x) => x.id === r3))
      if (m === 'PATCH') {
        const before = s.supervisorId
        const nome = typeof b.nome === 'string' ? b.nome.trim() : null
        if (
          nome &&
          nome.toLowerCase() !== s.nome.toLowerCase() &&
          departments.some((x) => x.nome.toLowerCase() === nome.toLowerCase())
        )
          throw new RequestError(409, `The sector ${nome} already exists.`)
        Object.assign(s, b, nome ? { nome } : {})
        if (b.supervisorId !== undefined && b.supervisorId !== before) applySupervisorDemo(s, before)
        register('setor.alterado', `Changed ${Object.keys(b).join(', ')} of the sector ${s.nome}`, {
          tipo: 'person',
          id: eu.id,
        })
        notify({ tipo: 'setor', setor: s })
        return [200, s]
      }
      if (m === 'DELETE') {
        for (const a of agents)
          if (a.setorId === s.id) {
            a.setorId = null
            notify({ tipo: 'agente', agente: a })
          }
        departments.splice(departments.indexOf(s), 1)
        register('setor.apagado', `Deleted the sector ${s.nome}`, { tipo: 'person', id: eu.id })
        notify({ tipo: 'setor', setor: s, removido: true })
        return [200, { ok: true }]
      }
      break
    }

    case 'cargos': {
      if (!r3 && m === 'POST') {
        const nome = String(b.nome ?? '').trim()
        if (!nome) throw new RequestError(400, 'Give the role a name.')
        if (
          ['dono', 'owner', 'admin', 'membro', 'member', 'todos'].includes(nome.toLowerCase()) ||
          teamRoles.some((c) => c.nome.toLowerCase() === nome.toLowerCase())
        )
          throw new RequestError(409, `The role ${nome} already exists.`)
        const ct: TeamRole = {
          id: newId('ct'),
          workspaceId: ws.id,
          nome,
          cor: String(b.cor ?? 'bleu'),
          descricao: String(b.descricao ?? ''),
          permissoes: (b.permissoes as TeamRole['permissoes']) ?? [],
          criadoEm: now(),
        }
        teamRoles.push(ct)
        register('cargo.criado', `Created the role ${ct.nome}`, { tipo: 'person', id: eu.id })
        notify({ tipo: 'cargoTime', cargo: ct })
        return [201, ct]
      }
      const ct = ensure(teamRoles.find((x) => x.id === r3))
      if (m === 'PATCH') {
        Object.assign(ct, b)
        register('cargo.alterado', `Changed the role ${ct.nome}`, { tipo: 'person', id: eu.id })
        notify({ tipo: 'cargoTime', cargo: ct })
        return [200, ct]
      }
      if (m === 'DELETE') {
        teamRoles.splice(teamRoles.indexOf(ct), 1)
        for (const p of people) p.cargos = p.cargos.filter((x) => x !== ct.id)
        register('cargo.apagado', `Deleted the role ${ct.nome}`, { tipo: 'person', id: eu.id })
        notify({ tipo: 'cargoTime', cargo: ct, removido: true })
        notify({ tipo: 'membros' })
        return [200, { ok: true }]
      }
      break
    }

    case 'equipe': {
      if (r3 === 'mapa' && r4 === 'mover' && m === 'POST') {
        const a = ensure(agent(String(b.agenteId)))
        const from = b.de ? ensure(conversations.find((c) => c.id === b.de)) : null
        const target = b.para ? ensure(conversations.find((c) => c.id === b.para)) : null
        if (target) addParticipant(target.id, { tipo: 'agent', id: a.id })
        if (from && from.id !== target?.id)
          participants.set(
            from.id,
            (participants.get(from.id) ?? []).filter((x) => !(x.tipo === 'agent' && x.id === a.id)),
          )
        register(
          'agente.canal',
          target
            ? from
              ? `Moved ${a.nome} from #${from.nome} to #${target.nome}`
              : `Put ${a.nome} in #${target.nome}`
            : `Removed ${a.nome} from #${from?.nome ?? '?'}`,
          { tipo: 'person', id: eu.id },
        )
        for (const x of [from, target]) if (x) notify({ tipo: 'conversa', conversa: conversationForList(x) })
        return [200, { ok: true }]
      }
      if (r3 === 'mapa') {
        const channels = conversations
          .filter((c) => c.tipo === 'channel')
          .map((c) => ({
            id: c.id,
            nome: c.nome,
            agentes: (participants.get(c.id) ?? []).filter((x) => x.tipo === 'agent').map((x) => x.id),
          }))
        const helps = new Map<string, { de: string; para: string; vezes: number }>()
        for (const e of events) {
          if (e.tipo !== 'agente.chamou' || e.criadoEm < now() - DAY || !e.atorId) continue
          const target = String(e.dados.para)
          const k = `${e.atorId}>${target}`
          const u = helps.get(k) ?? { de: e.atorId, para: target, vezes: 0 }
          u.vezes++
          helps.set(k, u)
        }
        return [200, { canais: channels, ajudas: [...helps.values()] }]
      }
      if (r3 === 'uso') {
        const days = Number(p.busca.get('dias') ?? 0)
        const since = days > 0 ? now() - Math.min(365, days) * DAY : monthStart()
        const summed = usageSumByPerson(
          runs.filter((e) => e.criadoEm >= since),
          demoPrice,
          demoOwner,
        )
        const usagePeople = demoMembers().map((mb) => {
          const u = summed.find((x) => x.pessoaId === mb.id)
          const limit = limitOf(mb, ws.ajustes.limites)
          return {
            pessoaId: mb.id,
            pedidos: u?.pedidos ?? 0,
            gasto: u?.gasto ?? 0,
            gastoMes: personUsage(mb.id).gasto,
            agentes: u?.agentes.slice(0, 5) ?? [],
            limite: limit.valor,
            origem: limit.origem,
            cuidaDe: agents.filter((a) => !a.arquivado && a.responsavelId === mb.id).map((a) => a.id),
            criou: agents.filter((a) => a.criadoPor === mb.id).length,
          }
        })
        const active = runs
          .filter((e) => ['running', 'waiting', 'queued'].includes(e.estado))
          .slice(0, 50)
          .map((e) => ({
            id: e.id,
            agenteId: e.agenteId,
            pessoaId: e.pessoaId,
            titulo: e.titulo,
            estado: e.estado,
            conversaId: e.conversaId,
            desde: e.criadoEm,
          }))
        return [200, { desde: since, todos: true, pessoas: usagePeople, agora: active }]
      }
      break
    }
  }
  return undefined
}
