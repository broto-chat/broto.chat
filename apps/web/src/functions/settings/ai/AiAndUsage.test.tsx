import { describe, expect, test } from 'bun:test'
import type { AiAccount } from '@broto/types'
import { renderToStaticMarkup } from 'react-dom/server'
import { hasLogo, Logo } from '../../../primitives/Logo'
import { AccountBadge, accountDetail, emailMask } from './accounts'

const account = (o: Partial<AiAccount> = {}): AiAccount => ({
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
    expect(renderToStaticMarkup(<AccountBadge account={account()} />)).toBe('')
    expect(renderToStaticMarkup(<AccountBadge account={account({ estado: 'disabled' })} />)).toContain(
      'Paused',
    )
    expect(renderToStaticMarkup(<AccountBadge account={account({ estado: 'invalid' })} />)).toContain(
      'refused',
    )
    expect(
      renderToStaticMarkup(
        <AccountBadge account={account({ estado: 'limit', limiteAte: Date.now() + 3_600_000 })} />,
      ),
    ).toContain('Out of limit, back')
  })
  test('the row shows type, plan and masked email, never the end of the credential', () => {
    const d = accountDetail(account())
    expect(d).toBe('Claude account · max · an•••@b.c')
    expect(accountDetail(account({ provedor: 'anthropic', email: '' }))).not.toContain('wxyz')
    expect(
      accountDetail(
        account({ provedor: 'openai', email: '', plano: '', enderecoBase: 'https://openrouter.ai/api/v1' }),
      ),
    ).toBe('OpenAI compatible · openrouter.ai')
    expect(emailMask('sem-arroba')).toBe('')
  })
  test('logos: known ones draw, the rest fall back to the initial', () => {
    expect(hasLogo('github')).toBe(true)
    expect(hasLogo('claude-code')).toBe(true)
    expect(hasLogo('app-que-nao-existe')).toBe(false)
    expect(renderToStaticMarkup(<Logo id="github" />)).toContain('<path')
    expect(Logo({ id: 'app-que-nao-existe' })).toBeNull()
  })
})
