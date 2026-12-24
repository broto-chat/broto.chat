import { describe, expect, test } from 'bun:test'
import type { WorkspaceLanguage } from '@broto/types'
import { appNoticeText, sendPushApp, validAppToken } from './pushApp'
import type { PushNotice } from './webpush'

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
      title: 'broto.chat',
      body: 'An agent is asking for your ok',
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

const SECRET = 'abc123segredo'

const sentBody = async (notice: PushNotice, language: WorkspaceLanguage) => {
  let body = ''
  await sendPushApp(
    [`expo:${T1}`],
    notice,
    async (_url, init) => {
      body = String(init.body)
      return Response.json({ data: [{ status: 'ok' }] })
    },
    language,
  )
  return body
}

describe('the native app notice sends nothing from the workspace to the push service', () => {
  const cases: { name: string; notice: PushNotice; leaks: string[] }[] = [
    {
      name: 'approval',
      notice: {
        titulo: 'Sol pede seu ok',
        texto: `Rodar \`curl -H "Authorization: Bearer ${SECRET}"\``,
        url: '/w/w1/caixa',
        etiqueta: 'aprovacoes',
      },
      leaks: [SECRET, 'Sol', 'Rodar', 'curl'],
    },
    {
      name: 'failure',
      notice: {
        titulo: 'Sol não conseguiu: Backup do cliente Acme',
        texto: `fetch falhou: token ${SECRET} recusado`,
        url: '/w/w1/c/conv1',
        etiqueta: 'falhas',
      },
      leaks: [SECRET, 'Sol', 'Acme', 'Backup', 'fetch'],
    },
    {
      name: 'mention',
      notice: {
        titulo: 'Sol mencionou você',
        texto: `@Ana a senha do painel é ${SECRET}`,
        url: '/w/w1/c/conv1',
        etiqueta: 'mencoes',
      },
      leaks: [SECRET, 'Sol', 'Ana', 'painel'],
    },
    {
      name: 'delivery',
      notice: {
        titulo: 'Pronto: Contrato da Acme',
        texto: 'PDF pronto',
        url: '/w/w1/biblioteca',
        etiqueta: 'entregas',
      },
      leaks: ['Acme', 'Contrato'],
    },
    {
      name: 'no tag',
      notice: { titulo: `Título com ${SECRET}`, texto: `Texto com ${SECRET}`, url: '/w/w1' },
      leaks: [SECRET, 'Título', 'Texto'],
    },
  ]
  for (const { name, notice, leaks } of cases)
    test(`${name}: only the generic text, the path and the tag`, async () => {
      for (const language of ['en', 'pt-BR'] as const) {
        const body = await sentBody(notice, language)
        for (const leak of leaks) expect(body).not.toContain(leak)
        const [sent] = JSON.parse(body) as Record<string, unknown>[]
        expect(sent).toMatchObject({
          ...appNoticeText(notice.etiqueta, language),
          data: { url: notice.url },
        })
        if (notice.etiqueta)
          expect(sent).toMatchObject({ collapseId: notice.etiqueta, threadId: notice.etiqueta })
      }
    })

  test('the generic text exists in each language and tells the notice type', () => {
    const tags = ['aprovacoes', 'falhas', 'mencoes', 'entregas', 'teste', undefined]
    expect(new Set(tags.map((tag) => appNoticeText(tag, 'en').body)).size).toBe(tags.length)
    for (const tag of tags) {
      expect(appNoticeText(tag, 'pt-BR').body).not.toBe(appNoticeText(tag, 'en').body)
      expect(appNoticeText(tag, 'en').title).toBe('broto.chat')
    }
    expect(appNoticeText('unknown-tag', 'en')).toEqual(appNoticeText(undefined, 'en'))
  })
})
