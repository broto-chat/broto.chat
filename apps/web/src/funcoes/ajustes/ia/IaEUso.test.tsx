import { describe, expect, test } from 'bun:test'
import type { ContaIa } from '@broto/tipos'
import { renderToStaticMarkup } from 'react-dom/server'
import { Logo, temLogo } from '../../../primitivas/Logo'
import { detalheDaConta, mascaraEmail, SeloConta } from './contas'

const conta = (o: Partial<ContaIa> = {}): ContaIa => ({
  id: 'c1',
  workspaceId: 'w',
  provedor: 'claude-code',
  apelido: 'Pessoal',
  email: 'ana@b.c',
  plano: 'max',
  ordem: 0,
  estado: 'ativa',
  limiteAte: null,
  ultimos4: 'wxyz',
  criadoPor: null,
  criadoEm: 0,
  atualizadoEm: 0,
  removidaEm: null,
  ...o,
})

describe('IA e uso', () => {
  test('selo diz o estado com texto; pronta não precisa de selo', () => {
    expect(renderToStaticMarkup(<SeloConta conta={conta()} />)).toBe('')
    expect(renderToStaticMarkup(<SeloConta conta={conta({ estado: 'desativada' })} />)).toContain('Paused')
    expect(renderToStaticMarkup(<SeloConta conta={conta({ estado: 'invalida' })} />)).toContain('refused')
    expect(
      renderToStaticMarkup(
        <SeloConta conta={conta({ estado: 'limite', limiteAte: Date.now() + 3_600_000 })} />,
      ),
    ).toContain('Out of limit, back')
  })
  test('a linha mostra tipo, plano e e-mail mascarado, nunca o fim da credencial', () => {
    const d = detalheDaConta(conta())
    expect(d).toBe('Claude account · max · an•••@b.c')
    expect(detalheDaConta(conta({ provedor: 'anthropic', email: '' }))).not.toContain('wxyz')
    expect(
      detalheDaConta(
        conta({ provedor: 'openai', email: '', plano: '', enderecoBase: 'https://openrouter.ai/api/v1' }),
      ),
    ).toBe('OpenAI compatible · openrouter.ai')
    expect(mascaraEmail('sem-arroba')).toBe('')
  })
  test('logos: os conhecidos desenham, o resto cai na inicial', () => {
    expect(temLogo('github')).toBe(true)
    expect(temLogo('claude-code')).toBe(true)
    expect(temLogo('app-que-nao-existe')).toBe(false)
    expect(renderToStaticMarkup(<Logo id="github" />)).toContain('<path')
    expect(Logo({ id: 'app-que-nao-existe' })).toBeNull()
  })
})
