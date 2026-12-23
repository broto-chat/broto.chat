import { describe, expect, test } from 'bun:test'
import { montaPrsDoPainel } from './prsDoPainel'
import type { AutoriaPr, PedidoVerificacao, VereditoPr } from './verificadorPr'

const agora = 100 * 3_600_000
const agentes = [
  { id: 'caio', nome: 'Caio' },
  { id: 'bia', nome: 'Bia' },
]

const veredito = (d: Partial<VereditoPr> = {}): VereditoPr => ({
  id: 'v1',
  workspaceId: 'w',
  repositorio: 'time/app',
  numero: 7,
  ramo: 'feat/x',
  patchId: 'p1',
  sha: 'a',
  verificadorId: 'bia',
  verificador: 'Bia',
  aprovado: true,
  motivo: 'faz o que diz',
  auditoria: '',
  prova: '',
  em: agora - 1000,
  valeAte: agora + 1000,
  ...d,
})

const pedido = (d: Partial<PedidoVerificacao> = {}): PedidoVerificacao => ({
  id: 'pd1',
  workspaceId: 'w',
  repositorio: 'time/app',
  numero: 7,
  ramo: 'feat/x',
  patchId: 'p1',
  autorId: 'caio',
  verificadorId: 'bia',
  tarefaId: null,
  pessoaId: null,
  origemConversaId: null,
  origemTarefaId: null,
  estado: 'requested',
  criadoEm: agora - 5000,
  atualizadoEm: agora - 5000,
  ...d,
})

const autoria: AutoriaPr[] = [
  {
    workspaceId: 'w',
    repositorio: 'time/app',
    ramo: 'feat/x',
    patchId: null,
    agenteId: 'caio',
    papel: 'created_branch',
    numero: null,
    em: 0,
  },
]

const monta = (d: { vereditos?: VereditoPr[]; pedidos?: PedidoVerificacao[] }) =>
  montaPrsDoPainel({ vereditos: [], pedidos: [], autoria, agentes, agora, ...d })

describe('PRs on the panel', () => {
  test('waiting: there is a request and no verdict', () => {
    const [pr] = monta({ pedidos: [pedido()] })
    expect(pr).toMatchObject({ estado: 'esperando', verificador: { id: 'bia', nome: 'Bia' }, veredito: null })
    expect(pr?.autores.map((a) => [a.nome, a.papeis])).toEqual([['Caio', ['created_branch']]])
  })

  test('approved and rejected, with the reason', () => {
    expect(monta({ pedidos: [pedido()], vereditos: [veredito()] })[0]).toMatchObject({
      estado: 'aprovado',
      veredito: 'approve',
      motivo: 'faz o que diz',
    })
    expect(monta({ vereditos: [veredito({ aprovado: false, motivo: 'falta teste' })] })[0]).toMatchObject({
      estado: 'reprovado',
      motivo: 'falta teste',
    })
  })

  test('overdue after 6 hours', () => {
    expect(monta({ vereditos: [veredito({ valeAte: agora })] })[0]?.estado).toBe('vencido')
  })

  test('no verifier when broto found nobody to verify', () => {
    expect(monta({ pedidos: [pedido({ estado: 'no_candidate', verificadorId: null })] })[0]).toMatchObject({
      estado: 'sem_verificador',
      verificador: null,
    })
  })

  test('an author verdict does not count and new content goes back to waiting', () => {
    expect(monta({ vereditos: [veredito({ verificadorId: 'caio', verificador: 'Caio' })] })[0]?.estado).toBe(
      'esperando',
    )
    const novo = pedido({ id: 'pd2', patchId: 'p2', criadoEm: agora, atualizadoEm: agora })
    expect(monta({ vereditos: [veredito()], pedidos: [novo] })[0]).toMatchObject({
      estado: 'esperando',
      patchId: 'p2',
    })
  })
})
