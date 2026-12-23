import { describe, expect, test } from 'bun:test'
import { useRef } from 'react'
import { renderToString } from 'react-dom/server'
import { useLembraPendentes } from './aprovacoes'
import { useCancelaEntradaAoSair } from './contas'
import { useAoAbrirConversa, useRolagemDaConversa } from './conversa'
import { useAvisoDeDigitacao, useDigitacao } from './digitacao'
import { useEspera } from './espera'
import { useFocoDaJanela } from './janela'
import {
  useEntregaElemento,
  useGestosDoMascote,
  usePonteiroNoElemento,
  useReacaoPedida,
  useReacoesDoMascote,
  useVagaDoMascote,
} from './mascote'
import { useSoltaMicrofoneAoSair } from './microfone'
import { useGuardaRascunhoAoSair, useTrocaDeRascunho } from './rascunho'
import { useMiniaturaDaTela, useTelaVnc } from './telaRemota'

let chamadas = 0
const conta = () => {
  chamadas++
}
const vazio = () => () => {}

function Tela() {
  const ref = useRef<HTMLDivElement>(null)
  useLembraPendentes([{ id: 'a' }], conta)
  useCancelaEntradaAoSair('w1', conta)
  useAoAbrirConversa('w1', 'c1', vazio)
  useRolagemDaConversa(conta, [1])
  useAvisoDeDigitacao('oi', conta)
  const d = useDigitacao(() => ({ para: conta }), ['a'])
  useFocoDaJanela(ref)
  useVagaDoMascote({ entra: () => ({ muda: conta, sai: conta }) }, { vivo: true }, conta)
  useEntregaElemento(ref, conta)
  useReacoesDoMascote({ registra: vazio }, 'ag', () => ({}))
  useGestosDoMascote({ registra: vazio }, new Set(), () => ({ vivo: 1, alvo: 2 }), [])
  usePonteiroNoElemento(ref, () => null, [])
  useReacaoPedida('feliz', () => true, conta)
  useSoltaMicrofoneAoSair(conta)
  const q = useEspera(false)
  useTrocaDeRascunho('k', conta)
  useGuardaRascunhoAoSair(conta)
  const estado = useTelaVnc(ref, { url: 'ws://x', assumir: false })
  const foto = useMiniaturaDaTela({ url: null, aCada: 1000, temConteudo: async () => true })
  return (
    <div ref={ref}>
      {estado} {String(foto)} {String(q.andando())} {typeof d.para}
    </div>
  )
}

describe('named hooks', () => {
  test('render without touching anything outside React', () => {
    const h = renderToString(<Tela />)
    expect(h).toContain('ligando')
    expect(h).toContain('null')
    expect(h).toContain('false')
    expect(chamadas).toBe(0)
  })
})
