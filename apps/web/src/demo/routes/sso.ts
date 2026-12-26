import type { RequestRecord, ResponseRecord } from '../server'
import { ws } from '../state'

let ssoSecret = false

export function ssoRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'sso': {
      if (!r3 && m === 'GET')
        return [
          200,
          {
            segredoGuardado: ssoSecret,
            volta: `https://broto.exemplo.com/api/sso/${ws.id}/callback`,
            entrar: '',
          },
        ]
      if (r3 === 'segredo' && m === 'PUT') {
        ssoSecret = Boolean(b.valor)
        return [200, { segredoGuardado: ssoSecret }]
      }
      if (r3 === 'testar' && m === 'POST') {
        const e = String(b.emissor ?? '')
        return [
          200,
          /^https:\/\/(login\.microsoftonline\.com|accounts\.google\.com|[\w-]+\.okta\.com)/.test(e)
            ? { ok: true, emissor: e }
            : { ok: false, erro: 'In the demo only Google, Microsoft and Okta addresses respond.' },
        ]
      }
      break
    }
  }
  return undefined
}
