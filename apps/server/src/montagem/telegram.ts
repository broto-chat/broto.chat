import type { Config } from '@broto/config'
import type { Db } from '@broto/db'
import type { Hono } from 'hono'
import type { Cifra } from '../cifra'
import { PonteTelegram } from '../telegram'

export interface DepsTelegram {
  db: Db
  cfg: Config
  cifra: Cifra
  fetchTelegram?: typeof fetch
  app: () => Pick<Hono, 'request'>
}

export function criaTelegram({ db, cfg, cifra, fetchTelegram, app }: DepsTelegram) {
  return new PonteTelegram({
    db,
    cifra,
    publicUrl: cfg.PUBLIC_URL,
    ...(fetchTelegram ? { fetch: fetchTelegram } : {}),
    chamaApi: (metodo, caminho, token, corpo) =>
      Promise.resolve(
        app().request(`http://broto.local${caminho}`, {
          method: metodo,
          headers: {
            authorization: `Bearer ${token}`,
            ...(corpo ? { 'content-type': 'application/json' } : {}),
          },
          ...(corpo ? { body: JSON.stringify(corpo) } : {}),
        }),
      ),
  })
}
