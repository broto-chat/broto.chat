import { ensure, type RequestRecord, type ResponseRecord } from '../server'
import { memories, notify } from '../state'

export function memoriesRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'memorias': {
      const me = ensure(memories.find((x) => x.id === r3))
      if (m === 'DELETE') {
        memories.splice(memories.indexOf(me), 1)
        notify({ tipo: 'memoria', memoria: me, removida: true })
        return [200, { ok: true }]
      }
      Object.assign(me, {
        ...(typeof b.texto === 'string' ? { texto: b.texto } : {}),
        ...(b.estado ? { estado: b.estado } : {}),
      })
      notify({ tipo: 'memoria', memoria: me })
      return [200, me]
    }
  }
  return undefined
}
