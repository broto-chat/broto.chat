import { registra } from '../criadores'
import { ErroPedido, eu, ws } from '../estado'
import { type Pedido, painel, type Resposta } from '../servidor'

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case undefined:
      if (m === 'DELETE')
        throw new ErroPedido(
          409,
          'In the demo you cannot delete the workspace. In your own broto.chat, you can.',
        )
      if (m === 'PATCH') {
        if (typeof b.nome === 'string') ws.nome = b.nome
        if (b.ajustes) Object.assign(ws.ajustes, b.ajustes)
        registra('workspace.alterado', 'Changed the workspace settings', { tipo: 'pessoa', id: eu.id })
        return [200, ws]
      }
      return [200, painel()]
  }
  return undefined
}
