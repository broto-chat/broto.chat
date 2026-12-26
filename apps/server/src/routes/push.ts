import { z } from 'zod'
import { credentialHash } from '../auth'
import type { RouteContext } from '../http/context'
import { requestLanguage, tr } from '../http/language'
import { body } from '../http/request'
import { APP_PREFIX, validAppToken } from '../pushApp'
import { bodyCipher, validEndpoint, vapidKeys } from '../webpush'

export function pushRoutes({ app, db, cifra, eu, empurraPush }: RouteContext) {
  app.get('/api/push/key', async (c) => {
    eu(c)
    return c.json({ chave: (await vapidKeys(db, cifra)).publica })
  })
  app.post('/api/push/subscriptions', async (c) => {
    const p = eu(c)
    const b = await body(
      c,
      z.object({
        endpoint: z.string().max(2048),
        keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
        nome: z.string().trim().max(80).optional(),
      }),
    )
    if (!validEndpoint(b.endpoint))
      return c.json({ erro: tr(c, 'That notification address does not belong to a known browser.') }, 400)
    try {
      bodyCipher({ endpoint: b.endpoint, p256dh: b.keys.p256dh, auth: b.keys.auth }, Buffer.from('x'))
    } catch {
      return c.json({ erro: tr(c, 'The device keys are not valid.') }, 400)
    }
    db.savePush(p.id, {
      endpoint: b.endpoint,
      p256dh: b.keys.p256dh,
      auth: b.keys.auth,
      nome: b.nome,
      sessionHash: credentialHash(c),
    })
    return c.json({ ok: true })
  })
  app.post('/api/push/subscriptions/renew', async (c) => {
    const p = eu(c)
    const b = await body(c, z.object({ endpoint: z.string().max(2048) }))
    const session = credentialHash(c)
    if (session) db.renewPush(p.id, b.endpoint, session)
    return c.json({ ok: true })
  })
  app.post('/api/push/app', async (c) => {
    const p = eu(c)
    const b = await body(
      c,
      z.object({ token: z.string().trim().max(300), nome: z.string().trim().max(80).optional() }),
    )
    if (!validAppToken(b.token)) return c.json({ erro: tr(c, 'That is not an app notification token.') }, 400)
    db.savePush(p.id, {
      endpoint: `${APP_PREFIX}${b.token}`,
      p256dh: '',
      auth: '',
      nome: b.nome,
      sessionHash: credentialHash(c),
    })
    return c.json({ ok: true })
  })
  app.delete('/api/push/app', async (c) => {
    const p = eu(c)
    const b = await body(c, z.object({ token: z.string().trim().max(300) }))
    db.deletePush(`${APP_PREFIX}${b.token}`, p.id)
    return c.json({ ok: true })
  })
  app.get('/api/push/subscriptions', (c) => c.json({ aparelhos: db.pushDevices(eu(c).id) }))
  app.delete('/api/push/subscriptions/:id', (c) => {
    if (!db.deletePushById(c.req.param('id'), eu(c).id))
      return c.json({ erro: tr(c, 'That device is not on your list.') }, 404)
    return c.json({ ok: true })
  })
  const lastPushTest = new Map<string, number>()
  app.post('/api/push/test', async (c) => {
    const p = eu(c)
    const devices = db.pushOf(p.id)
    if (!devices.length) return c.json({ erro: tr(c, 'No device receives notifications yet.') }, 409)
    const now = Date.now()
    const before = lastPushTest.get(p.id) ?? 0
    if (now - before < 10_000) {
      c.header('Retry-After', String(Math.ceil((10_000 - (now - before)) / 1000)))
      return c.json({ erro: tr(c, 'Wait a few seconds before testing again.') }, 429)
    }
    lastPushTest.set(p.id, now)
    const notice = {
      titulo: tr(c, 'Test notice'),
      texto: tr(c, 'If you read this, notifications on this device work.'),
      url: '/',
      etiqueta: 'teste',
    }
    const sent = await empurraPush(devices, notice, requestLanguage(c))
    return c.json({ ok: true, aparelhos: devices.length, enviados: sent })
  })
  app.delete('/api/push/subscriptions', async (c) => {
    const p = eu(c)
    const b = await body(c, z.object({ endpoint: z.string().max(2048) }))
    db.deletePush(b.endpoint, p.id)
    return c.json({ ok: true })
  })
}
