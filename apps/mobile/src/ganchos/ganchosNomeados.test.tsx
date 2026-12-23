import { describe, expect, mock, test } from 'bun:test'
import { renderToString } from 'react-dom/server'

let escondeu = 0
mock.module('expo-splash-screen', () => ({
  hideAsync: async () => {
    escondeu++
  },
}))

const { useComecaOApp, useEscondeAAbertura, useToquesDosAvisos } = await import('./app')
const { useFotosDoChapeu } = await import('./chapeu')
const { useAoAbrirConversa, useDigitacao } = await import('./conversa')
const { useConfiguracaoDoMascote, useGestosDoMascote, useReacaoPedida, useReacoesDoMascote } = await import(
  './mascote'
)

let chamadas = 0
const conta = () => {
  chamadas++
}
const solta = () => {
  chamadas++
  return conta
}
const chave = {}

function Tela() {
  useComecaOApp(async () => conta())
  useEscondeAAbertura(true)
  useToquesDosAvisos(true, solta)
  const fotos = useFotosDoChapeu('coroa', async () => ['foto'])
  useAoAbrirConversa('c1', solta)
  const d = useDigitacao(() => ({ para: conta }), ['a'])
  useConfiguracaoDoMascote(conta, { estado: 'parado' })
  useReacoesDoMascote(
    () => conta,
    'ag',
    chave,
    () => ({}),
  )
  useGestosDoMascote({ registra: () => conta, marcaVivo: () => conta }, 'ag', chave, () => ({}))
  useReacaoPedida('pula', conta)
  return <p>{fotos === null && d ? 'ok' : 'não'}</p>
}

describe('ganchos nomeados', () => {
  test('nada roda durante o render', () => {
    expect(renderToString(<Tela />)).toContain('ok')
    expect(chamadas).toBe(0)
    expect(escondeu).toBe(0)
  })
})
