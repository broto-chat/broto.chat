import { describe, expect, test } from 'bun:test'
import type { Agent, Id } from '@broto/types'
import { AccountError } from './accountError'
import { type AccountChoice, providerWithAccounts } from './accounts'
import type { Provider, RequestRecord, ResponseRecord } from './history'

const agent = { id: 'a1', provedor: 'claude-code', contaIaId: null } as unknown as Agent
const request = {} as RequestRecord
const ok = (text: string): ResponseRecord => ({ texto: text }) as unknown as ResponseRecord

/** Contas em ordem; cada uma responde ou falha com o erro dado. */
function scenario(accounts: { id: Id; falha?: AccountError | Error }[]) {
  const marked: [Id, string][] = []
  const good: Id[] = []
  const used: Id[] = []
  const accountFor = (_a: Agent, skip: ReadonlySet<Id>): AccountChoice => {
    if (!accounts.length) return { tipo: 'nenhuma' }
    const c = accounts.find((x) => !skip.has(x.id) && !marked.some(([id]) => id === x.id))
    return c
      ? { tipo: 'conta', id: c.id, apelido: c.id, chave: '', pasta: `/p/${c.id}` }
      : { tipo: 'esgotadas' }
  }
  const factory = (c: { pasta?: string | undefined }): Provider => ({
    async responde() {
      const account = accounts.find((x) => `/p/${x.id}` === c.pasta)
      if (account?.falha) throw account.falha
      return ok(account?.id ?? '?')
    },
  })
  const withoutAccount = (): Provider => ({ responde: async () => ok('máquina') })
  const p = providerWithAccounts(
    agent,
    {
      contaPara: accountFor,
      marcaConta: (id, code) => marked.push([id, code]),
      contaOk: (id) => good.push(id),
    },
    factory,
    withoutAccount,
    (id) => used.push(id),
  )
  return { p, marcadas: marked, boas: good, usadas: used }
}

describe('várias contas por provedor', () => {
  test('with no account at all uses the machine login', async () => {
    const { p } = scenario([])
    expect(((await p.responde(request)) as unknown as { texto: string }).texto).toBe('máquina')
  })

  test('the first at the limit is flagged and the next one answers', async () => {
    const { p, marcadas, usadas, boas } = scenario([
      { id: 'c1', falha: new AccountError('limite_esgotado', 'Claude', 'limite', 123) },
      { id: 'c2' },
    ])
    expect(((await p.responde(request)) as unknown as { texto: string }).texto).toBe('c2')
    expect(marcadas).toEqual([['c1', 'limite_esgotado']])
    expect(usadas).toEqual(['c2'])
    expect(boas).toEqual(['c2'])
  })

  test('the switch tells which account was left, even on the first call of a run', async () => {
    const from: (string | undefined)[] = []
    const p = providerWithAccounts(
      agent,
      {
        contaPara: (_a, skip) => {
          const id = skip.has('c1') ? 'c2' : 'c1'
          return { tipo: 'conta', id, apelido: id === 'c1' ? 'Pessoal' : 'Trabalho', chave: '' }
        },
      },
      (c) => ({
        responde: async () => {
          if (c.id === 'c1') throw new AccountError('limite_esgotado', 'Claude', 'limite')
          return ok(c.id)
        },
      }),
      () => ({ responde: async () => ok('máquina') }),
      (_id, left) => from.push(left),
    )
    await p.responde(request)
    expect(from).toEqual(['Pessoal'])
  })

  test('an expired login also switches account', async () => {
    const { p, marcadas } = scenario([
      { id: 'c1', falha: new AccountError('login_expirado', 'Claude', 'saiu') },
      { id: 'c2' },
    ])
    await p.responde(request)
    expect(marcadas).toEqual([['c1', 'login_expirado']])
  })

  test('all unavailable: returns the last error, without falling back to the machine', async () => {
    const { p, marcadas } = scenario([
      { id: 'c1', falha: new AccountError('limite_esgotado', 'Claude', 'limite') },
      { id: 'c2', falha: new AccountError('credito_esgotado', 'Claude', 'crédito') },
    ])
    await expect(p.responde(request)).rejects.toMatchObject({ codigo: 'credito_esgotado' })
    expect(marcadas.map(([id]) => id)).toEqual(['c1', 'c2'])
  })

  test('an error that is not an account error neither switches nor flags', async () => {
    const { p, marcadas } = scenario([{ id: 'c1', falha: new Error('rede caiu') }, { id: 'c2' }])
    await expect(p.responde(request)).rejects.toThrow('rede caiu')
    expect(marcadas).toEqual([])
  })
})
