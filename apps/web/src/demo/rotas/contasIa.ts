import type { AiAccount } from '@broto/types'
import { avisa, contaDemo, contasIa, ErroPedido, ws } from '../estado'
import { exige, type Pedido, type Resposta } from '../servidor'

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3, r4] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'contas-ia': {
      if (!r3) {
        if (m === 'POST') {
          const c = contaDemo({
            id: `ci-${contasIa.length + 1}`,
            provedor: b.provedor as AiAccount['provedor'],
            apelido: String(b.apelido ?? 'Account'),
            ordem: contasIa.length,
            ...(typeof b.enderecoBase === 'string' ? { enderecoBase: b.enderecoBase } : {}),
          })
          contasIa.push(c)
          avisa({ tipo: 'contas_ia', workspaceId: ws.id })
          return [201, c]
        }
        return [200, contasIa]
      }
      if (r3 === 'reordenar') {
        const ids = b.ids as string[]
        contasIa.sort((x, y) => ids.indexOf(x.id) - ids.indexOf(y.id))
        contasIa.forEach((c, i) => {
          c.ordem = i
        })
        return [200, { ok: true }]
      }
      if (r3 === 'claude') throw new ErroPedido(409, 'The demo has no real login.')
      const c = exige(contasIa.find((x) => x.id === r3))
      if (m === 'PATCH') Object.assign(c, b)
      if (m === 'DELETE') c.removidaEm = Date.now()
      if (r4 === 'restaurar') c.removidaEm = null
      avisa({ tipo: 'contas_ia', workspaceId: ws.id })
      return [200, c]
    }
  }
  return undefined
}
