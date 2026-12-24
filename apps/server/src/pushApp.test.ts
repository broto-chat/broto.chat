import { expect, test } from 'bun:test'
import { sendPushApp, validAppToken } from './pushApp'

const T1 = 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]'
const T2 = 'ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]'

test('app token: only the Expo format', () => {
  expect(validAppToken(T1)).toBe(true)
  expect(validAppToken('ExpoPushToken[cccccccccccc]')).toBe(true)
  expect(validAppToken('https://fcm.googleapis.com/x')).toBe(false)
  expect(validAppToken('ExponentPushToken[a b]')).toBe(false)
})

test('delivers through Expo and returns the device that no longer exists', async () => {
  const requests: { url: string; corpo: unknown }[] = []
  const search = async (url: string, init: RequestInit) => {
    requests.push({ url, corpo: JSON.parse(String(init.body)) })
    return Response.json({
      data: [{ status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }],
    })
  }
  const deadSubscriptions = await sendPushApp(
    [`expo:${T1}`, `expo:${T2}`, 'expo:lixo'],
    { titulo: 'Sol pede seu ok', texto: 'Mandar e-mail', url: '/w/w1/caixa', etiqueta: 'aprovacoes' },
    search,
  )
  expect(deadSubscriptions.sort()).toEqual([`expo:${T2}`, 'expo:lixo'].sort())
  expect(requests).toHaveLength(1)
  expect(requests[0]?.url).toBe('https://exp.host/--/api/v2/push/send')
  expect(requests[0]?.corpo).toEqual([
    expect.objectContaining({
      to: T1,
      title: 'Sol pede seu ok',
      body: 'Mandar e-mail',
      data: { url: '/w/w1/caixa' },
    }),
    expect.objectContaining({ to: T2 }),
  ])
})

test('without network, nobody is deleted', async () => {
  const deadSubscriptions = await sendPushApp(
    [`expo:${T1}`],
    { titulo: 'a', texto: 'b', url: '/' },
    async () => {
      throw new Error('sem rede')
    },
  )
  expect(deadSubscriptions).toEqual([])
})
