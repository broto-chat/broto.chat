import { register } from '../criadores'
import { panel, type RequestRecord, type ResponseRecord } from '../server'
import { eu, RequestError, ws } from '../state'

export function workspaceRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case undefined:
      if (m === 'DELETE')
        throw new RequestError(
          409,
          'In the demo you cannot delete the workspace. In your own broto.chat, you can.',
        )
      if (m === 'PATCH') {
        if (typeof b.nome === 'string') ws.nome = b.nome
        if (b.ajustes) Object.assign(ws.ajustes, b.ajustes)
        register('workspace.alterado', 'Changed the workspace settings', { tipo: 'person', id: eu.id })
        return [200, ws]
      }
      return [200, panel()]
  }
  return undefined
}
