import type { Context } from 'hono'
import { hashDoToken } from '../auth'
import type { RouteContext } from '../http/context'
import { catalogoDaPessoa, respondeMcp } from '../mcp'

export function mcpRoutes({ app, db, motor }: RouteContext) {
  app.all('/api/mcp/bridge', (c) => {
    const token = c.req.header('authorization')?.match(/^Bearer (.+)$/)?.[1] ?? ''
    const p = token ? motor.bridge(token) : null
    return respondeMcp(
      c,
      p
        ? {
            nome: 'broto',
            instrucoes:
              "broto.chat tools for this run: create and change agents, tasks, memory, vault, send work to colleagues. Sensitive actions may wait for a person's ok: the call only returns when they decide.",
            ferramentas: p.ferramentas,
            chama: p.chama,
          }
        : null,
    )
  })

  const personConnector = (c: Context, token: string) => {
    const person = /^brt_[\w-]+$/.test(token) ? db.sessionPerson(hashDoToken(token), 'token') : null
    const api = async (method: string, path: string, data?: unknown) => {
      const r = await app.request(path, {
        method: method,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        ...(data ? { body: JSON.stringify(data) } : {}),
      })
      const type = r.headers.get('content-type') ?? ''
      return { status: r.status, dados: type.includes('json') ? await r.json() : await r.text() }
    }
    return respondeMcp(c, person ? catalogoDaPessoa(api, person.nome) : null)
  }
  app.all('/api/mcp/person', (c) =>
    personConnector(c, c.req.header('authorization')?.match(/^Bearer (.+)$/)?.[1] ?? ''),
  )
  app.all('/api/mcp/person/:token', (c) => personConnector(c, c.req.param('token')))
}
