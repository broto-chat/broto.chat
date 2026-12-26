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
    { url: '/w/w1/caixa', etiqueta: 'aprovacoes' },
    'pt-BR',
    search,
  )
  expect(deadSubscriptions.sort()).toEqual([`expo:${T2}`, 'expo:lixo'].sort())
  expect(requests).toHaveLength(1)
  expect(requests[0]?.url).toBe('https://exp.host/--/api/v2/push/send')
  expect(requests[0]?.corpo).toEqual([
    expect.objectContaining({
      to: T1,
      title: 'broto.chat',
      body: 'Tem algo esperando seu ok.',
      data: { url: '/w/w1/caixa' },
    }),
    expect.objectContaining({ to: T2 }),
  ])
})

test('without network, nobody is deleted', async () => {
  const deadSubscriptions = await sendPushApp([`expo:${T1}`], { url: '/' }, 'en', async () => {
    throw new Error('sem rede')
  })
  expect(deadSubscriptions).toEqual([])
})

const PRIVATE = 'conteudo-que-nao-pode-sair'

for (const [kind, expected] of [
  ['aprovacoes', 'Tem algo esperando seu ok.'],
  ['falhas', 'Um trabalho não terminou.'],
  ['mencoes', 'Mencionaram você numa conversa.'],
] as const) {
  test(`the ${kind} notice leaves with a generic text only`, async () => {
    let sent = ''
    const notice = {
      titulo: `Sol: ${PRIVATE}`,
      texto: `rodar relatorio ${PRIVATE}`,
      url: '/w/w1/caixa',
      etiqueta: kind,
    }
    await sendPushApp([`expo:${T1}`], notice, 'pt-BR', async (_url, init) => {
      sent = String(init.body)
      return Response.json({ data: [{ status: 'ok' }] })
    })
    expect(sent).not.toContain(PRIVATE)
    expect(sent).not.toContain('Sol')
    expect(JSON.parse(sent)).toEqual([
      expect.objectContaining({ title: 'broto.chat', body: expected, data: { url: '/w/w1/caixa' } }),
    ])
  })
}
