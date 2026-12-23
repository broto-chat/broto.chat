import { expect, test } from 'bun:test'
import { enviaPushApp, tokenDoAppValido } from './pushApp'

const T1 = 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]'
const T2 = 'ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]'

test('app token: only the Expo format', () => {
  expect(tokenDoAppValido(T1)).toBe(true)
  expect(tokenDoAppValido('ExpoPushToken[cccccccccccc]')).toBe(true)
  expect(tokenDoAppValido('https://fcm.googleapis.com/x')).toBe(false)
  expect(tokenDoAppValido('ExponentPushToken[a b]')).toBe(false)
})

test('delivers through Expo and returns the device that no longer exists', async () => {
  const pedidos: { url: string; corpo: unknown }[] = []
  const busca = async (url: string, init: RequestInit) => {
    pedidos.push({ url, corpo: JSON.parse(String(init.body)) })
    return Response.json({
      data: [{ status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }],
    })
  }
  const mortos = await enviaPushApp(
    [`expo:${T1}`, `expo:${T2}`, 'expo:lixo'],
    { titulo: 'Sol pede seu ok', texto: 'Mandar e-mail', url: '/w/w1/caixa', etiqueta: 'aprovacoes' },
    busca,
  )
  expect(mortos.sort()).toEqual([`expo:${T2}`, 'expo:lixo'].sort())
  expect(pedidos).toHaveLength(1)
  expect(pedidos[0]?.url).toBe('https://exp.host/--/api/v2/push/send')
  expect(pedidos[0]?.corpo).toEqual([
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
  const mortos = await enviaPushApp([`expo:${T1}`], { titulo: 'a', texto: 'b', url: '/' }, async () => {
    throw new Error('sem rede')
  })
  expect(mortos).toEqual([])
})
