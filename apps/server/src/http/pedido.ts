import { type Id, type Parametros, type Pessoa, preenche, type Workspace } from '@broto/tipos'
import type { Context } from 'hono'
import { z } from 'zod'

export type Vars = { pessoa: Pessoa; workspace: Workspace; cargo: string }

export type ComQuem = Pick<Context<{ Variables: Vars }>, 'get'>

export class ErroPedido extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 415 | 502,
    readonly chave: string,
    readonly parametros?: Parametros,
  ) {
    super(preenche(chave, parametros))
  }
}

export class ErroDeCorpo extends ErroPedido {
  constructor(readonly erroZod: z.ZodError) {
    super(400, z.prettifyError(erroZod))
  }
}

export async function corpo<T extends z.ZodType>(
  c: { req: { json: () => Promise<unknown> } },
  esquema: T,
): Promise<z.infer<T>> {
  const bruto = await c.req.json().catch(() => ({}))
  const r = esquema.safeParse(bruto)
  if (!r.success) throw new ErroDeCorpo(r.error)
  return r.data
}

export function exigeJson(c: { req: { header: (n: string) => string | undefined } }) {
  const tipo = (c.req.header('content-type') ?? '').split(';')[0]?.trim().toLowerCase()
  if (tipo !== 'application/json') throw new ErroPedido(415, 'Send the body as application/json.')
}

export const doWs = <T extends { workspaceId: Id }>(x: T | null, ws: Workspace): T => {
  if (!x || x.workspaceId !== ws.id) throw new ErroPedido(404, 'Not found.')
  return x
}
