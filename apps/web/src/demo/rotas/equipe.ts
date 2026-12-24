import {
  createCycle,
  type Department,
  limitOf,
  monthStart,
  type TeamRole,
  usageSumByPerson,
} from '@broto/types'
import { adicionaParticipante, agente, conversaParaLista, criaSetorDemo, registra } from '../criadores'
import {
  agentes,
  agora,
  avisa,
  cargosTime,
  conversas,
  DIA,
  ErroPedido,
  eu,
  eventos,
  execucoes,
  membrosDemo,
  novoId,
  participantes,
  pessoas,
  setores,
  ws,
} from '../estado'
import { donoDemo, exige, type Pedido, precoDemo, type Resposta, usoDaPessoa } from '../servidor'

function aplicaSupervisorDemo(s: Department, antes: string | null) {
  for (const a of agentes) {
    if (a.setorId !== s.id) continue
    let r = a.respondeA
    if (antes && r === antes) r = null
    if (s.supervisorId && a.id !== s.supervisorId && !createCycle(a.id, s.supervisorId, agentes))
      r = s.supervisorId
    if (r !== a.respondeA) {
      a.respondeA = r
      avisa({ tipo: 'agente', agente: a })
    }
  }
}

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3, r4] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'setores': {
      if (r3 === 'ordem' && m === 'POST') {
        ;(b.ids as string[]).forEach((id, i) => {
          const s = setores.find((x) => x.id === id)
          if (s) s.ordem = i
        })
        for (const s of setores) avisa({ tipo: 'setor', setor: s })
        return [200, setores]
      }
      if (!r3 && m === 'POST') {
        const nome = String(b.nome ?? '').trim()
        if (!nome) throw new ErroPedido(400, 'Give the sector a name.')
        if (setores.some((s) => s.nome.toLowerCase() === nome.toLowerCase()))
          throw new ErroPedido(409, `The sector ${nome} already exists.`)
        const s = criaSetorDemo(nome, String(b.cor ?? 'violet'), (b.responsavelId as string | null) ?? eu.id)
        for (const id of (b.agentes as string[] | undefined) ?? []) {
          const a = agente(id)
          if (a) {
            a.setorId = s.id
            avisa({ tipo: 'agente', agente: a })
          }
        }
        registra('setor.criado', `Created the sector ${s.nome}`, { tipo: 'person', id: eu.id })
        avisa({ tipo: 'setor', setor: s })
        return [201, s]
      }
      const s = exige(setores.find((x) => x.id === r3))
      if (m === 'PATCH') {
        const antes = s.supervisorId
        const nome = typeof b.nome === 'string' ? b.nome.trim() : null
        if (
          nome &&
          nome.toLowerCase() !== s.nome.toLowerCase() &&
          setores.some((x) => x.nome.toLowerCase() === nome.toLowerCase())
        )
          throw new ErroPedido(409, `The sector ${nome} already exists.`)
        Object.assign(s, b, nome ? { nome } : {})
        if (b.supervisorId !== undefined && b.supervisorId !== antes) aplicaSupervisorDemo(s, antes)
        registra('setor.alterado', `Changed ${Object.keys(b).join(', ')} of the sector ${s.nome}`, {
          tipo: 'person',
          id: eu.id,
        })
        avisa({ tipo: 'setor', setor: s })
        return [200, s]
      }
      if (m === 'DELETE') {
        for (const a of agentes)
          if (a.setorId === s.id) {
            a.setorId = null
            avisa({ tipo: 'agente', agente: a })
          }
        setores.splice(setores.indexOf(s), 1)
        registra('setor.apagado', `Deleted the sector ${s.nome}`, { tipo: 'person', id: eu.id })
        avisa({ tipo: 'setor', setor: s, removido: true })
        return [200, { ok: true }]
      }
      break
    }

    case 'cargos': {
      if (!r3 && m === 'POST') {
        const nome = String(b.nome ?? '').trim()
        if (!nome) throw new ErroPedido(400, 'Give the role a name.')
        if (
          ['dono', 'owner', 'admin', 'membro', 'member', 'todos'].includes(nome.toLowerCase()) ||
          cargosTime.some((c) => c.nome.toLowerCase() === nome.toLowerCase())
        )
          throw new ErroPedido(409, `The role ${nome} already exists.`)
        const ct: TeamRole = {
          id: novoId('ct'),
          workspaceId: ws.id,
          nome,
          cor: String(b.cor ?? 'bleu'),
          descricao: String(b.descricao ?? ''),
          permissoes: (b.permissoes as TeamRole['permissoes']) ?? [],
          criadoEm: agora(),
        }
        cargosTime.push(ct)
        registra('cargo.criado', `Created the role ${ct.nome}`, { tipo: 'person', id: eu.id })
        avisa({ tipo: 'cargoTime', cargo: ct })
        return [201, ct]
      }
      const ct = exige(cargosTime.find((x) => x.id === r3))
      if (m === 'PATCH') {
        Object.assign(ct, b)
        registra('cargo.alterado', `Changed the role ${ct.nome}`, { tipo: 'person', id: eu.id })
        avisa({ tipo: 'cargoTime', cargo: ct })
        return [200, ct]
      }
      if (m === 'DELETE') {
        cargosTime.splice(cargosTime.indexOf(ct), 1)
        for (const p of pessoas) p.cargos = p.cargos.filter((x) => x !== ct.id)
        registra('cargo.apagado', `Deleted the role ${ct.nome}`, { tipo: 'person', id: eu.id })
        avisa({ tipo: 'cargoTime', cargo: ct, removido: true })
        avisa({ tipo: 'membros' })
        return [200, { ok: true }]
      }
      break
    }

    case 'equipe': {
      if (r3 === 'mapa' && r4 === 'mover' && m === 'POST') {
        const a = exige(agente(String(b.agenteId)))
        const de = b.de ? exige(conversas.find((c) => c.id === b.de)) : null
        const para = b.para ? exige(conversas.find((c) => c.id === b.para)) : null
        if (para) adicionaParticipante(para.id, { tipo: 'agent', id: a.id })
        if (de && de.id !== para?.id)
          participantes.set(
            de.id,
            (participantes.get(de.id) ?? []).filter((x) => !(x.tipo === 'agent' && x.id === a.id)),
          )
        registra(
          'agente.canal',
          para
            ? de
              ? `Moved ${a.nome} from #${de.nome} to #${para.nome}`
              : `Put ${a.nome} in #${para.nome}`
            : `Removed ${a.nome} from #${de?.nome ?? '?'}`,
          { tipo: 'person', id: eu.id },
        )
        for (const x of [de, para]) if (x) avisa({ tipo: 'conversa', conversa: conversaParaLista(x) })
        return [200, { ok: true }]
      }
      if (r3 === 'mapa') {
        const canais = conversas
          .filter((c) => c.tipo === 'channel')
          .map((c) => ({
            id: c.id,
            nome: c.nome,
            agentes: (participantes.get(c.id) ?? []).filter((x) => x.tipo === 'agent').map((x) => x.id),
          }))
        const ajudas = new Map<string, { de: string; para: string; vezes: number }>()
        for (const e of eventos) {
          if (e.tipo !== 'agente.chamou' || e.criadoEm < agora() - DIA || !e.atorId) continue
          const para = String(e.dados.para)
          const k = `${e.atorId}>${para}`
          const u = ajudas.get(k) ?? { de: e.atorId, para, vezes: 0 }
          u.vezes++
          ajudas.set(k, u)
        }
        return [200, { canais, ajudas: [...ajudas.values()] }]
      }
      if (r3 === 'uso') {
        const dias = Number(p.busca.get('dias') ?? 0)
        const desde = dias > 0 ? agora() - Math.min(365, dias) * DIA : monthStart()
        const somados = usageSumByPerson(
          execucoes.filter((e) => e.criadoEm >= desde),
          precoDemo,
          donoDemo,
        )
        const pessoasUso = membrosDemo().map((mb) => {
          const u = somados.find((x) => x.pessoaId === mb.id)
          const lim = limitOf(mb, ws.ajustes.limites)
          return {
            pessoaId: mb.id,
            pedidos: u?.pedidos ?? 0,
            gasto: u?.gasto ?? 0,
            gastoMes: usoDaPessoa(mb.id).gasto,
            agentes: u?.agentes.slice(0, 5) ?? [],
            limite: lim.valor,
            origem: lim.origem,
            cuidaDe: agentes.filter((a) => !a.arquivado && a.responsavelId === mb.id).map((a) => a.id),
            criou: agentes.filter((a) => a.criadoPor === mb.id).length,
          }
        })
        const ativas = execucoes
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
        return [200, { desde, todos: true, pessoas: pessoasUso, agora: ativas }]
      }
      break
    }
  }
  return undefined
}
