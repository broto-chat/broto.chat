import type { Id, Notice } from '@broto/types'
import { streamSSE } from 'hono/streaming'
import type { RouteContext } from '../http/context'
import { CHANGE_VIEW, type NoticeView, visibleNotice } from '../visibleNotice'

export function eventsRoutes({
  w,
  db,
  central,
  leitor,
  conversaDaExecucao,
  permissoes,
  visao,
}: RouteContext) {
  w.get('/events', (c) => {
    const ws = c.get('workspace')
    const eu = c.get('pessoa').id
    let seen: { v: NoticeView; em: number } | null = null
    const nowView = () => {
      if (!seen || Date.now() - seen.em > 30_000) {
        const v = visao(c)
        seen = {
          em: Date.now(),
          v: {
            pessoaId: eu,
            tudo: v.escopo === 'tudo',
            ve: v.ve,
            setores: new Set(v.setores.map((x) => x.id)),
            auditoria: permissoes(c).has('auditoria.ver'),
            decide: leitor(c).decide,
            routineAgent: (id) => db.routine(id)?.agenteId ?? null,
          },
        }
      }
      return seen.v
    }
    const participa = (id: Id) => {
      const conversation = db.conversation(id)
      if (!conversation || conversation.workspaceId !== ws.id) return null
      return db.participants(id).some((x) => x.tipo === 'person' && x.id === eu)
    }
    return streamSSE(c, async (s) => {
      const queue: { a: Notice; id: string }[] = []
      let wake: (() => void) | null = null
      let outside = false
      const delivery = (a: Notice, id: string) => {
        if (outside) return
        if (!db.member(ws.id, eu)) {
          outside = true
          wake?.()
          return
        }
        if (CHANGE_VIEW.has(a.tipo)) seen = null
        let filtrado: Notice | null = null
        try {
          filtrado = visibleNotice(a, nowView(), participa, conversaDaExecucao)
        } catch {}
        if (!filtrado) return
        queue.push({ a: filtrado, id })
        wake?.()
      }
      const target = central.listen(ws.id, delivery)
      const miss = central.since(ws.id, c.req.header('last-event-id'))
      const missingNotices = 'avisos' in miss ? miss.avisos : []
      for (const x of missingNotices) delivery(x.a, x.id)
      s.onAbort(() => {
        target()
        wake?.()
      })
      await s.writeSSE({ event: 'pronto', data: '{}' })
      if ('motivo' in miss) {
        await s.writeSSE({ event: 'recarregue', data: JSON.stringify({ motivo: miss.motivo }) })
      }
      while (!s.aborted && !outside) {
        if (!queue.length) {
          await Promise.race([
            new Promise<void>((r) => {
              wake = r
            }),
            Bun.sleep(25_000),
          ])
          wake = null
          if (outside) break
          if (!queue.length) {
            await s.writeSSE({ event: 'ping', data: '{}' })
            continue
          }
        }
        const x = queue.shift() as { a: Notice; id: string }
        await s.writeSSE({ event: 'aviso', id: x.id, data: JSON.stringify(x.a) })
      }
      target()
    })
  })
}
