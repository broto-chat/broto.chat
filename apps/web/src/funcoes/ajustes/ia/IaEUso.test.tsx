import { describe, expect, test } from 'bun:test'
import type { AiAccount } from '@broto/tipos'
import { renderToStaticMarkup } from 'react-dom/server'
import { Logo, temLogo } from '../../../primitivas/Logo'
import { detalheDaConta, mascaraEmail, SeloConta } from './contas'

const conta = (o: Partial<AiAccount> = {}): AiAccount => ({
  id: 'c1',
  workspaceId: 'w',
  provedor: 'claude-code',
  apelido: 'Pessoal',
  email: 'ana@b.c',
  plano: 'max',
  ordem: 0,
  estado: 'active',
  limiteAte: null,
  ultimos4: 'wxyz',
  criadoPor: null,
  criadoEm: 0,
  atualizadoEm: 0,
  removidaEm: null,
  ...o,
})

describe('AI and usage', () => {
  test('badge says the state with text; ready needs no badge', () => {
    expect(renderToStaticMarkup(<SeloConta conta={conta()} />)).toBe('')
    expect(renderToStaticMarkup(<SeloConta conta={conta({ estado: 'disabled' })} />)).toContain('Paused')
    expect(renderToStaticMarkup(<SeloConta conta={conta({ estado: 'invalid' })} />)).toContain('refused')
    expect(
      renderToStaticMarkup(
        <SeloConta conta={conta({ estado: 'limit', limiteAte: Date.now() + 3_600_000 })} />,
      ),
    ).toContain('Out of limit, back')
  })
  test('the row shows type, plan and masked email, never the end of the credential', () => {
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
  test('logos: known ones draw, the rest fall back to the initial', () => {
    expect(temLogo('github')).toBe(true)
    expect(temLogo('claude-code')).toBe(true)
    expect(temLogo('app-que-nao-existe')).toBe(false)
    expect(renderToStaticMarkup(<Logo id="github" />)).toContain('<path')
    expect(Logo({ id: 'app-que-nao-existe' })).toBeNull()
  })
})
