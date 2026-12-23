import { describe, expect, test } from 'bun:test'
import type { Idioma } from '@broto/tipos'
import { enviaPushApp, textoDoAvisoDoApp, tokenDoAppValido } from './pushApp'
import type { AvisoPush } from './webpush'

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
      title: 'broto.chat',
      body: 'An agent is asking for your ok',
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

const SEGREDO = 'abc123segredo'

const corpoEnviado = async (aviso: AvisoPush, idioma?: Idioma) => {
  let corpo = ''
  await enviaPushApp(
    [`expo:${T1}`],
    aviso,
    async (_url, init) => {
      corpo = String(init.body)
      return Response.json({ data: [{ status: 'ok' }] })
    },
    idioma,
  )
  return corpo
}

describe('the native app notice sends nothing from the workspace to the push service', () => {
  const casos: { tipo: string; aviso: AvisoPush; vazados: string[] }[] = [
    {
      tipo: 'pedido de ok',
      aviso: {
        titulo: 'Sol pede seu ok',
        texto: `Rodar \`curl -H "Authorization: Bearer ${SEGREDO}"\``,
        url: '/w/w1/caixa',
        etiqueta: 'aprovacoes',
      },
      vazados: [SEGREDO, 'Sol', 'Rodar', 'curl'],
    },
    {
      tipo: 'falha',
      aviso: {
        titulo: 'Sol não conseguiu: Backup do cliente Acme',
        texto: `fetch falhou: token ${SEGREDO} recusado`,
        url: '/w/w1/c/conv1',
        etiqueta: 'falhas',
      },
      vazados: [SEGREDO, 'Sol', 'Acme', 'Backup', 'fetch'],
    },
    {
      tipo: 'menção',
      aviso: {
        titulo: 'Sol mencionou você',
        texto: `@Ana a senha do painel é ${SEGREDO}`,
        url: '/w/w1/c/conv1',
        etiqueta: 'mencoes',
      },
      vazados: [SEGREDO, 'Sol', 'Ana', 'painel'],
    },
    {
      tipo: 'entrega',
      aviso: {
        titulo: 'Pronto: Contrato da Acme',
        texto: 'PDF pronto',
        url: '/w/w1/biblioteca',
        etiqueta: 'entregas',
      },
      vazados: ['Acme', 'Contrato'],
    },
    {
      tipo: 'sem etiqueta',
      aviso: { titulo: `Título com ${SEGREDO}`, texto: `Texto com ${SEGREDO}`, url: '/w/w1' },
      vazados: [SEGREDO, 'Título', 'Texto'],
    },
  ]
  for (const { tipo, aviso, vazados } of casos)
    test(`${tipo}: only the generic text, the path and the tag`, async () => {
      for (const idioma of ['en', 'pt-BR'] as const) {
        const corpo = await corpoEnviado(aviso, idioma)
        for (const v of vazados) expect(corpo).not.toContain(v)
        const [enviado] = JSON.parse(corpo) as Record<string, unknown>[]
        const generico = textoDoAvisoDoApp(aviso.etiqueta, idioma)
        expect(enviado).toMatchObject({
          title: generico.titulo,
          body: generico.texto,
          data: { url: aviso.url },
        })
        if (aviso.etiqueta)
          expect(enviado).toMatchObject({ collapseId: aviso.etiqueta, threadId: aviso.etiqueta })
      }
    })

  test('the generic text exists in each language and tells the notice type', () => {
    const etiquetas = ['aprovacoes', 'falhas', 'mencoes', 'entregas', 'teste', undefined]
    const textos = etiquetas.map((e) => textoDoAvisoDoApp(e, 'en').texto)
    expect(new Set(textos).size).toBe(etiquetas.length)
    for (const e of etiquetas) {
      expect(textoDoAvisoDoApp(e, 'pt-BR').texto).not.toBe(textoDoAvisoDoApp(e, 'en').texto)
      expect(textoDoAvisoDoApp(e, 'en').titulo).toBe('broto.chat')
    }
    expect(textoDoAvisoDoApp('etiqueta-que-nao-existe', 'en')).toEqual(textoDoAvisoDoApp(undefined, 'en'))
  })
})
