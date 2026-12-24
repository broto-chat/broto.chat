import type { ManagementChange } from '@broto/tipos'
import { agente } from '../criadores'
import {
  agora,
  avisa,
  cargosTime,
  conexoes,
  convites,
  ErroPedido,
  eu,
  mudancasDemo,
  novoId,
  pessoas,
  propostasDemo,
  rotinas,
  setores,
  ws,
} from '../estado'
import { aplicaDemo } from '../gestao'
import { exige, type Pedido, type Resposta } from '../servidor'

function desfazEquipeDemo(mu: ManagementChange) {
  const tira = <T extends { id: string }>(l: T[]) => {
    const i = l.findIndex((x) => x.id === mu.alvoId)
    if (i >= 0) l.splice(i, 1)
  }
  if (mu.alvoTipo === 'convite') tira(convites)
  else if (mu.alvoTipo === 'pessoa') Object.assign(pessoas.find((x) => x.id === mu.alvoId) ?? {}, mu.antes)
  else if (mu.alvoTipo === 'cargo') {
    if (mu.acao === 'criar') tira(cargosTime)
    else Object.assign(cargosTime.find((x) => x.id === mu.alvoId) ?? {}, mu.antes)
  } else if (mu.alvoTipo === 'setor') {
    if (mu.acao === 'criar') tira(setores)
    else Object.assign(setores.find((x) => x.id === mu.alvoId) ?? {}, mu.antes)
  } else if (mu.alvoTipo === 'conexao') {
    const cx = conexoes.find((x) => x.id === mu.alvoId)
    if (cx && mu.antes) {
      if (typeof mu.antes.nome === 'string') cx.nome = mu.antes.nome
      if (typeof mu.antes.ligada === 'boolean') cx.estado = mu.antes.ligada ? 'connected' : 'disconnected'
      avisa({ tipo: 'conexao', conexao: cx })
    }
  } else throw new ErroPedido(409, 'In the demo this only works in the installed version.')
  avisa({ tipo: 'membros' })
}

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3, r4] = p.partes
  const m = p.metodo
  switch (r2) {
    case 'mudancas': {
      if (!r3 && m === 'GET') {
        const alvo = p.busca.get('alvo')
        return [200, mudancasDemo.filter((x) => !alvo || x.alvoId === alvo)]
      }
      const mu = exige(mudancasDemo.find((x) => x.id === r3))
      if (r4 === 'desfazer' && m === 'POST') {
        if (mu.desfeitaEm) throw new ErroPedido(409, 'This change has already been undone.')
        const volta: ManagementChange = {
          ...mu,
          id: novoId('mu'),
          acao: 'desfazer',
          autorTipo: 'person',
          autorId: eu.id,
          antes: mu.depois,
          depois: mu.antes ?? { arquivado: true },
          propostaId: null,
          motivo: 'undone from the screen',
          criadoEm: agora(),
        }
        const a = mu.alvoTipo === 'agente' ? agente(mu.alvoId) : undefined
        if (a && mu.acao === 'criar') a.arquivado = true
        else if (a) Object.assign(a, mu.antes)
        else if (mu.alvoTipo === 'workspace') Object.assign(ws.ajustes, mu.antes)
        else if (mu.alvoTipo === 'rotina') {
          const i = rotinas.findIndex((r) => r.id === mu.alvoId)
          if (i >= 0) rotinas.splice(i, 1)
        } else desfazEquipeDemo(mu)
        if (a) avisa({ tipo: 'agente', agente: a })
        mu.desfeitaEm = agora()
        mu.desfeitaPor = eu.id
        mudancasDemo.unshift(volta)
        avisa({ tipo: 'mudanca', mudanca: volta })
        return [200, volta]
      }
      break
    }

    case 'propostas': {
      if (!r3 && m === 'GET') return [200, propostasDemo]
      const pr = exige(propostasDemo.find((x) => x.id === r3))
      if (pr.estado !== 'open') throw new ErroPedido(409, 'This proposal has already been decided.')
      if (r4 === 'aplicar' && m === 'POST') {
        for (const item of pr.itens) aplicaDemo(item, { tipo: 'person', id: eu.id }, pr.id, pr.titulo)
        Object.assign(pr, { estado: 'applied', decididaPor: eu.id, decididaEm: agora() })
      } else if (r4 === 'recusar' && m === 'POST') {
        Object.assign(pr, { estado: 'declined', decididaPor: eu.id, decididaEm: agora() })
      } else break
      avisa({ tipo: 'proposta', proposta: pr })
      return [200, pr]
    }
  }
  return undefined
}
