import { describe, expect, test } from 'bun:test'
import type { Agente, Id } from '@broto/tipos'
import { type EscolhaDeConta, provedorComContas } from './contas'
import { ErroDeConta } from './erroDeConta'
import type { Pedido, Provedor, Resposta } from './historico'

const agente = { id: 'a1', provedor: 'claude-code', contaIaId: null } as unknown as Agente
const pedido = {} as Pedido
const ok = (texto: string): Resposta => ({ texto }) as unknown as Resposta

/** Contas em ordem; cada uma responde ou falha com o erro dado. */
function cenario(contas: { id: Id; falha?: ErroDeConta | Error }[]) {
  const marcadas: [Id, string][] = []
  const boas: Id[] = []
  const usadas: Id[] = []
  const contaPara = (_a: Agente, pular: ReadonlySet<Id>): EscolhaDeConta => {
    if (!contas.length) return { tipo: 'nenhuma' }
    const c = contas.find((x) => !pular.has(x.id) && !marcadas.some(([id]) => id === x.id))
    return c
      ? { tipo: 'conta', id: c.id, apelido: c.id, chave: '', pasta: `/p/${c.id}` }
      : { tipo: 'esgotadas' }
  }
  const fabrica = (c: { pasta?: string | undefined }): Provedor => ({
    async responde() {
      const conta = contas.find((x) => `/p/${x.id}` === c.pasta)
      if (conta?.falha) throw conta.falha
      return ok(conta?.id ?? '?')
    },
  })
  const semConta = (): Provedor => ({ responde: async () => ok('máquina') })
  const p = provedorComContas(
    agente,
    {
      contaPara,
      marcaConta: (id, codigo) => marcadas.push([id, codigo]),
      contaOk: (id) => boas.push(id),
    },
    fabrica,
    semConta,
    (id) => usadas.push(id),
  )
  return { p, marcadas, boas, usadas }
}

describe('várias contas por provedor', () => {
  test('with no account at all uses the machine login', async () => {
    const { p } = cenario([])
    expect(((await p.responde(pedido)) as unknown as { texto: string }).texto).toBe('máquina')
  })

  test('the first at the limit is flagged and the next one answers', async () => {
    const { p, marcadas, usadas, boas } = cenario([
      { id: 'c1', falha: new ErroDeConta('limite_esgotado', 'Claude', 'limite', 123) },
      { id: 'c2' },
    ])
    expect(((await p.responde(pedido)) as unknown as { texto: string }).texto).toBe('c2')
    expect(marcadas).toEqual([['c1', 'limite_esgotado']])
    expect(usadas).toEqual(['c2'])
    expect(boas).toEqual(['c2'])
  })

  test('an expired login also switches account', async () => {
    const { p, marcadas } = cenario([
      { id: 'c1', falha: new ErroDeConta('login_expirado', 'Claude', 'saiu') },
      { id: 'c2' },
    ])
    await p.responde(pedido)
    expect(marcadas).toEqual([['c1', 'login_expirado']])
  })

  test('all unavailable: returns the last error, without falling back to the machine', async () => {
    const { p, marcadas } = cenario([
      { id: 'c1', falha: new ErroDeConta('limite_esgotado', 'Claude', 'limite') },
      { id: 'c2', falha: new ErroDeConta('credito_esgotado', 'Claude', 'crédito') },
    ])
    await expect(p.responde(pedido)).rejects.toMatchObject({ codigo: 'credito_esgotado' })
    expect(marcadas.map(([id]) => id)).toEqual(['c1', 'c2'])
  })

  test('an error that is not an account error neither switches nor flags', async () => {
    const { p, marcadas } = cenario([{ id: 'c1', falha: new Error('rede caiu') }, { id: 'c2' }])
    await expect(p.responde(pedido)).rejects.toThrow('rede caiu')
    expect(marcadas).toEqual([])
  })
})
