import { z } from 'zod'
import type { Contexto } from '../http/contexto'
import { idiomaDoPedido, tr } from '../http/idioma'
import { corpo } from '../http/pedido'
import { PREFIXO_APP, tokenDoAppValido } from '../pushApp'
import { chavesVapid, cifraCorpo, endpointValido } from '../webpush'

export function rotas({ app, db, cifra, eu, empurraPush }: Contexto) {
  app.get('/api/push/key', async (c) => {
    eu(c)
    return c.json({ chave: (await chavesVapid(db, cifra)).publica })
  })
  app.post('/api/push/subscriptions', async (c) => {
    const p = eu(c)
    const b = await corpo(
      c,
      z.object({
        endpoint: z.string().max(2048),
        keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
        nome: z.string().trim().max(80).optional(),
      }),
    )
    if (!endpointValido(b.endpoint))
      return c.json({ erro: tr(c, 'That notification address does not belong to a known browser.') }, 400)
    try {
      cifraCorpo({ endpoint: b.endpoint, p256dh: b.keys.p256dh, auth: b.keys.auth }, Buffer.from('x'))
    } catch {
      return c.json({ erro: tr(c, 'The device keys are not valid.') }, 400)
    }
    db.guardaPush(p.id, { endpoint: b.endpoint, p256dh: b.keys.p256dh, auth: b.keys.auth, nome: b.nome })
    return c.json({ ok: true })
  })
  app.post('/api/push/app', async (c) => {
    const p = eu(c)
    const b = await corpo(
      c,
      z.object({ token: z.string().trim().max(300), nome: z.string().trim().max(80).optional() }),
    )
    if (!tokenDoAppValido(b.token))
      return c.json({ erro: tr(c, 'That is not an app notification token.') }, 400)
    db.guardaPush(p.id, { endpoint: `${PREFIXO_APP}${b.token}`, p256dh: '', auth: '', nome: b.nome })
    return c.json({ ok: true })
  })
  app.delete('/api/push/app', async (c) => {
    const p = eu(c)
    const b = await corpo(c, z.object({ token: z.string().trim().max(300) }))
    db.apagaPush(`${PREFIXO_APP}${b.token}`, p.id)
    return c.json({ ok: true })
  })
  app.get('/api/push/subscriptions', (c) => c.json({ aparelhos: db.aparelhosPush(eu(c).id) }))
  app.delete('/api/push/subscriptions/:id', (c) => {
    if (!db.apagaPushPorId(c.req.param('id'), eu(c).id))
      return c.json({ erro: tr(c, 'That device is not on your list.') }, 404)
    return c.json({ ok: true })
  })
  const ultimoTestePush = new Map<string, number>()
  app.post('/api/push/test', async (c) => {
    const p = eu(c)
    const aparelhos = db.pushDe(p.id)
    if (!aparelhos.length) return c.json({ erro: tr(c, 'No device receives notifications yet.') }, 409)
    const agora = Date.now()
    const antes = ultimoTestePush.get(p.id) ?? 0
    if (agora - antes < 10_000) {
      c.header('Retry-After', String(Math.ceil((10_000 - (agora - antes)) / 1000)))
      return c.json({ erro: tr(c, 'Wait a few seconds before testing again.') }, 429)
    }
    ultimoTestePush.set(p.id, agora)
    const enviados = await empurraPush(
      aparelhos,
      {
        titulo: tr(c, 'Test notice'),
        texto: tr(c, 'If you read this, notifications on this device work.'),
        url: '/',
        etiqueta: 'teste',
      },
      idiomaDoPedido(c),
    )
    return c.json({ ok: true, aparelhos: aparelhos.length, enviados })
  })
  app.delete('/api/push/subscriptions', async (c) => {
    const p = eu(c)
    const b = await corpo(c, z.object({ endpoint: z.string().max(2048) }))
    db.apagaPush(b.endpoint, p.id)
    return c.json({ ok: true })
  })
}
