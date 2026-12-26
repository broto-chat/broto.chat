import type { Id, Person, Role, Workspace } from '@broto/types'
import type { Context } from 'hono'
import { z } from 'zod'
import { Failure, type Fields } from '../failure'

export type Vars = { pessoa: Person; workspace: Workspace; cargo: Role }

export type WithWho = Pick<Context<{ Variables: Vars }>, 'get'>

export class RequestError extends Failure {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 415 | 502,
    key: string,
    parameters?: Fields,
  ) {
    super(key, parameters)
  }

  static from(status: RequestError['status'], error: unknown) {
    if (error instanceof Failure) return new RequestError(status, error.chave, error.parametros)
    return new RequestError(status, error instanceof Error ? error.message : String(error))
  }
}

export class BodyError extends RequestError {
  constructor(readonly erroZod: z.ZodError) {
    super(400, z.prettifyError(erroZod))
  }
}

export async function body<T extends z.ZodType>(
  c: { req: { json: () => Promise<unknown> } },
  schema: T,
): Promise<z.infer<T>> {
  const raw = await c.req.json().catch(() => ({}))
  const r = schema.safeParse(raw)
  if (!r.success) throw new BodyError(r.error)
  return r.data
}

export function requireJson(c: { req: { header: (n: string) => string | undefined } }) {
  const type = (c.req.header('content-type') ?? '').split(';')[0]?.trim().toLowerCase()
  if (type !== 'application/json') throw new RequestError(415, 'Send the body as application/json.')
}

export const ofWs = <T extends { workspaceId: Id }>(x: T | null, ws: Workspace): T => {
  if (!x || x.workspaceId !== ws.id) throw new RequestError(404, 'Not found.')
  return x
}
