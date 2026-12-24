import type { Config } from '@broto/config'
import type { Db } from '@broto/db'
import type { Hono } from 'hono'
import type { Cipher } from '../cipher'
import { TelegramBridge } from '../telegram'

export interface DepsTelegram {
  db: Db
  cfg: Config
  cifra: Cipher
  fetchTelegram?: typeof fetch
  app: () => Pick<Hono, 'request'>
}

export function createTelegram({ db, cfg, cifra, fetchTelegram, app }: DepsTelegram) {
  return new TelegramBridge({
    db,
    cifra,
    publicUrl: cfg.PUBLIC_URL,
    ...(fetchTelegram ? { fetch: fetchTelegram } : {}),
    chamaApi: (method, path, token, body) =>
      Promise.resolve(
        app().request(`http://broto.local${path}`, {
          method: method,
          headers: {
            authorization: `Bearer ${token}`,
            ...(body ? { 'content-type': 'application/json' } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        }),
      ),
  })
}
