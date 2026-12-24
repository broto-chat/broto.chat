import type { Context } from 'hono'
import { hashDoToken } from '../auth'
import type { RouteContext } from '../http/context'
import { catalogoDaPessoa, respondeMcp } from '../mcp'

export function rotas({ app, db, motor }: RouteContext) {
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

  const conectorDaPessoa = (c: Context, token: string) => {
    const pessoa = /^brt_[\w-]+$/.test(token) ? db.sessionPerson(hashDoToken(token), 'token') : null
    const api = async (metodo: string, caminho: string, dados?: unknown) => {
      const r = await app.request(caminho, {
        method: metodo,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        ...(dados ? { body: JSON.stringify(dados) } : {}),
      })
      const tipo = r.headers.get('content-type') ?? ''
      return { status: r.status, dados: tipo.includes('json') ? await r.json() : await r.text() }
    }
    return respondeMcp(c, pessoa ? catalogoDaPessoa(api, pessoa.nome) : null)
  }
  app.all('/api/mcp/person', (c) =>
    conectorDaPessoa(c, c.req.header('authorization')?.match(/^Bearer (.+)$/)?.[1] ?? ''),
  )
  app.all('/api/mcp/person/:token', (c) => conectorDaPessoa(c, c.req.param('token')))
}
