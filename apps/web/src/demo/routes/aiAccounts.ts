import type { AiAccount } from '@broto/types'
import { ensure, type RequestRecord, type ResponseRecord } from '../server'
import { aiAccounts, demoAccount, notify, RequestError, ws } from '../state'

export function aiAccountsRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3, r4] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'contas-ia': {
      if (!r3) {
        if (m === 'POST') {
          const c = demoAccount({
            id: `ci-${aiAccounts.length + 1}`,
            provedor: b.provedor as AiAccount['provedor'],
            apelido: String(b.apelido ?? 'Account'),
            ordem: aiAccounts.length,
            ...(typeof b.enderecoBase === 'string' ? { enderecoBase: b.enderecoBase } : {}),
          })
          aiAccounts.push(c)
          notify({ tipo: 'contas_ia', workspaceId: ws.id })
          return [201, c]
        }
        return [200, aiAccounts]
      }
      if (r3 === 'reordenar') {
        const ids = b.ids as string[]
        aiAccounts.sort((x, y) => ids.indexOf(x.id) - ids.indexOf(y.id))
        aiAccounts.forEach((c, i) => {
          c.ordem = i
        })
        return [200, { ok: true }]
      }
      if (r3 === 'claude') throw new RequestError(409, 'The demo has no real login.')
      const c = ensure(aiAccounts.find((x) => x.id === r3))
      if (m === 'PATCH') Object.assign(c, b)
      if (m === 'DELETE') c.removidaEm = Date.now()
      if (r4 === 'restaurar') c.removidaEm = null
      notify({ tipo: 'contas_ia', workspaceId: ws.id })
      return [200, c]
    }
  }
  return undefined
}
