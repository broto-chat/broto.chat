import { expect, test } from 'bun:test'
import { createDecipheriv, createECDH, createHmac, type ECDH } from 'node:crypto'
import { config } from '@broto/config'
import type { Db } from '@broto/db'
import { DEFAULT_PREFERENCES, type Notice } from '@broto/types'
import { createCipher } from './cipher'
import { createNoticesOutsideApp } from './composition/notices'
import type { Permissions } from './http/context'

const expand = (salt: Buffer, ikm: Buffer, info: Buffer, size: number) => {
  const prk = createHmac('sha256', salt).update(ikm).digest()
  return createHmac('sha256', prk)
    .update(Buffer.concat([info, Buffer.from([1])]))
    .digest()
    .subarray(0, size)
}

function open(body: Buffer, device: ECDH, auth: Buffer) {
  const salt = body.subarray(0, 16)
  const sender = body.subarray(21, 86)
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), device.getPublicKey(), sender])
  const ikm = expand(auth, device.computeSecret(sender), info, 32)
  const key = expand(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16)
  const nonce = expand(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12)
  const d = createDecipheriv('aes-128-gcm', key, nonce)
  d.setAuthTag(body.subarray(-16))
  const text = Buffer.concat([d.update(body.subarray(86, -16)), d.final()])
  return JSON.parse(text.subarray(0, -1).toString())
}

test('browser notices are told apart by ok request and by conversation', async () => {
  const device = createECDH('prime256v1')
  device.generateKeys()
  const auth = Buffer.alloc(16, 1)
  const sent: { key?: string; url: string }[] = []
  const preferences = DEFAULT_PREFERENCES
  const db = {
    workspace: () => ({ id: 'w1', ajustes: { fuso: 'UTC' } }),
    agent: () => null,
    departments: () => [],
    members: () => [{ id: 'p1', nome: 'Ana Lima', email: 'ana@each.test' }],
    preferences: () => ({ ...preferences, notificacoes: { ...preferences.notificacoes, silencio: null } }),
    person: () => null,
    pushOf: () => [
      {
        endpoint: 'https://fcm.googleapis.com/fcm/send/device',
        p256dh: device.getPublicKey().toString('base64url'),
        auth: auth.toString('base64url'),
      },
    ],
    serverState: () => null,
    setServerState: () => {},
  } as unknown as Db
  const notices = createNoticesOutsideApp({
    db,
    cfg: config({ OLLAMA_URL: 'http://127.0.0.1:1' }),
    cifra: await createCipher('s'.repeat(32)),
    enviador: null,
    log: { error: () => {} } as never,
    permissoes: {} as Permissions,
    buscaPush: async (_url, init) => {
      sent.push(open(init.body as Buffer, device, auth))
      return new Response(null, { status: 201 })
    },
  })
  const request = (id: string) =>
    ({ tipo: 'aprovacao', aprovacao: { id, estado: 'pending', titulo: id, agenteId: 'a1' } }) as Notice
  notices.porEmail('w1', request('r1'))
  notices.porEmail('w1', request('r2'))
  notices.porEmail('w1', {
    tipo: 'mensagem',
    conversaId: 'c1',
    mensagem: { autorTipo: 'agent', autorId: 'a1', texto: '@Ana look' },
  } as Notice)
  for (let i = 0; i < 100 && sent.length < 3; i++) await Bun.sleep(10)
  expect(sent.map((n) => [n.key, n.url]).sort()).toEqual([
    ['aprovacoes:r1', '/w/w1/caixa?request=r1'],
    ['aprovacoes:r2', '/w/w1/caixa?request=r2'],
    ['mencoes:c1', '/w/w1/c/c1'],
  ])
})
