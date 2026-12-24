import { buildInbox } from '@broto/types'
import { withDescription } from '../criadores'
import type { RequestRecord, ResponseRecord } from '../server'
import {
  agents,
  approvals,
  conversations,
  DAY,
  deliveries,
  eu,
  exampleRequests,
  messages,
  now,
  pages,
  people,
  routines,
  runs,
  stateInbox,
  tasks,
} from '../state'

function exampleSummary() {
  const empty = { mostrar: false, fora: 0, grupos: { esperando: [], falhou: [], feito: [] }, total: 0 }
  if (typeof location === 'undefined' || new URLSearchParams(location.search).get('resumo') !== '1')
    return empty
  const h = 3_600_000
  const it = (n: number, type: string, title: string, author: string, hours: number) => ({
    chave: `exemplo-resumo-${n}`,
    tipo: type,
    titulo: title,
    autor: author,
    em: now() - hours * h,
  })
  const groups = {
    esperando: [
      it(1, 'aprovacao', 'Call api.nimbo.dev/v1/plans', 'Ana', 1),
      it(2, 'mencao', 'Davi mentioned you in #product', 'Davi', 2),
    ],
    falhou: [it(3, 'falha', 'The backup routine did not finish', 'Teo', 3)],
    feito: [
      it(4, 'entrega', 'Weekly summary ready', 'Ana', 1),
      it(5, 'entrega', 'Cost spreadsheet updated', 'Davi', 2),
      it(6, 'wiki', 'Page "How to launch" reviewed', 'Davi', 3),
      it(7, 'entrega', 'Login screen captures', 'Teo', 4),
      it(8, 'entrega', 'Notes from the meeting with Bia', 'Ana', 5),
    ],
  }
  return { mostrar: true, fora: 6 * h, grupos: groups, total: 8 }
}

export function inboxRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'resumo':
      return [200, m === 'GET' ? exampleSummary() : { ok: true }]

    case 'caixa': {
      if (r3 === 'vista' && m === 'POST') stateInbox.vistaEm = now()
      if (r3 === 'arquiva' && m === 'POST')
        stateInbox.arquivadas = [...new Set([...stateInbox.arquivadas, ...((b.chaves as string[]) ?? [])])]
      if (r3 === 'desarquiva' && m === 'POST') {
        const back = new Set((b.chaves as string[]) ?? [])
        stateInbox.arquivadas = stateInbox.arquivadas.filter((key) => !back.has(key))
      }
      const since = now() - 14 * DAY
      const items = buildInbox({
        pessoa: eu,
        agentes: agents,
        conversas: conversations,
        pessoas: people,
        aprovacoes: approvals,
        mensagens: messages.filter((x) => x.criadoEm >= since && x.texto.includes('@')),
        perguntas: messages.filter(
          (x) =>
            x.autorTipo === 'agent' &&
            x.partes.some((p) => p.tipo === 'choices' && !p.resposta) &&
            !messages.some(
              (y) =>
                y.conversaId === x.conversaId &&
                (y.threadId ?? null) === (x.threadId ?? null) &&
                y.autorTipo === 'person' &&
                y.criadoEm > x.criadoEm,
            ),
        ),
        enquetes: messages.filter((x) => x.partes.some((p) => p.tipo === 'poll' && !p.fechada)),
        threads: messages.filter(
          (x) =>
            x.threadId &&
            messages.some(
              (y) =>
                y.autorTipo === 'person' &&
                y.autorId === eu.id &&
                (y.id === x.threadId || y.threadId === x.threadId),
            ),
        ),
        execucoes: runs,
        entregas: deliveries,
        tarefas: tasks,
        paginas: pages,
        verificacoesParadas: exampleRequests,
        desde: since,
      }).filter((i) => i.pendente || !stateInbox.arquivadas.includes(i.chave))
      return [200, { itens: items, vistaEm: stateInbox.vistaEm }]
    }

    case 'inicio': {
      const dayStart = new Date().setHours(0, 0, 0, 0)
      return [
        200,
        {
          aprovacoes: approvals.filter((a) => a.estado === 'pending'),
          ativas: runs.filter((e) => ['running', 'queued', 'waiting'].includes(e.estado)),
          entregas: deliveries.slice(0, 6),
          rotinas: routines
            .filter(
              (r) => (r.proximaEm && r.proximaEm < dayStart + DAY) || (r.ultimaEm && r.ultimaEm >= dayStart),
            )
            .map(withDescription),
        },
      ]
    }
  }
  return undefined
}
