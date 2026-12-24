import type { Id, Notice } from '@broto/types'
import { streamSSE } from 'hono/streaming'
import { avisoVisivel, MUDA_VISAO, type VisaoDoAviso } from '../avisoVisivel'
import type { RouteContext } from '../http/context'

export function rotas({ w, db, central, leitor, conversaDaExecucao, permissoes, visao }: RouteContext) {
  w.get('/events', (c) => {
    const ws = c.get('workspace')
    const eu = c.get('pessoa').id
    let vista: { v: VisaoDoAviso; em: number } | null = null
    const visaoAgora = () => {
      if (!vista || Date.now() - vista.em > 30_000) {
        const v = visao(c)
        vista = {
          em: Date.now(),
          v: {
            pessoaId: eu,
            tudo: v.escopo === 'tudo',
            ve: v.ve,
            setores: new Set(v.setores.map((x) => x.id)),
            auditoria: permissoes(c).has('auditoria.ver'),
            decide: leitor(c).decide,
          },
        }
      }
      return vista.v
    }
    const participa = (id: Id) => {
      const conv = db.conversation(id)
      if (!conv || conv.workspaceId !== ws.id) return null
      return db.participants(id).some((x) => x.tipo === 'person' && x.id === eu)
    }
    return streamSSE(c, async (s) => {
      const fila: { a: Notice; id: string }[] = []
      let acorda: (() => void) | null = null
      let fora = false
      const entrega = (a: Notice, id: string) => {
        if (fora) return
        if (!db.member(ws.id, eu)) {
          fora = true
          acorda?.()
          return
        }
        if (MUDA_VISAO.has(a.tipo)) vista = null
        let filtrado: Notice | null = null
        try {
          filtrado = avisoVisivel(a, visaoAgora(), participa, conversaDaExecucao)
        } catch {}
        if (!filtrado) return
        fila.push({ a: filtrado, id })
        acorda?.()
      }
      const para = central.ouve(ws.id, entrega)
      const falta = central.desde(ws.id, c.req.header('last-event-id'))
      const avisosFaltantes = 'avisos' in falta ? falta.avisos : []
      for (const x of avisosFaltantes) entrega(x.a, x.id)
      s.onAbort(() => {
        para()
        acorda?.()
      })
      await s.writeSSE({ event: 'pronto', data: '{}' })
      if ('motivo' in falta) {
        await s.writeSSE({ event: 'recarregue', data: JSON.stringify({ motivo: falta.motivo }) })
      }
      while (!s.aborted && !fora) {
        if (!fila.length) {
          await Promise.race([
            new Promise<void>((r) => {
              acorda = r
            }),
            Bun.sleep(25_000),
          ])
          acorda = null
          if (fora) break
          if (!fila.length) {
            await s.writeSSE({ event: 'ping', data: '{}' })
            continue
          }
        }
        const x = fila.shift() as { a: Notice; id: string }
        await s.writeSSE({ event: 'aviso', id: x.id, data: JSON.stringify(x.a) })
      }
      para()
    })
  })
}
