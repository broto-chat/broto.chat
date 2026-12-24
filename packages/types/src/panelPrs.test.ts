import { describe, expect, test } from 'bun:test'
import { buildPanelPrs } from './panelPrs'
import type { CheckRequest, PrAuthorship, PrVerdict } from './prVerifier'

const now = 100 * 3_600_000
const agents = [
  { id: 'caio', nome: 'Caio' },
  { id: 'bia', nome: 'Bia' },
]

const verdict = (d: Partial<PrVerdict> = {}): PrVerdict => ({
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
  em: now - 1000,
  valeAte: now + 1000,
  ...d,
})

const request = (d: Partial<CheckRequest> = {}): CheckRequest => ({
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
  criadoEm: now - 5000,
  atualizadoEm: now - 5000,
  ...d,
})

const authorship: PrAuthorship[] = [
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

const build = (d: { vereditos?: PrVerdict[]; pedidos?: CheckRequest[] }) =>
  buildPanelPrs({ vereditos: [], pedidos: [], autoria: authorship, agentes: agents, agora: now, ...d })

describe('PRs on the panel', () => {
  test('waiting: there is a request and no verdict', () => {
    const [pr] = build({ pedidos: [request()] })
    expect(pr).toMatchObject({ estado: 'esperando', verificador: { id: 'bia', nome: 'Bia' }, veredito: null })
    expect(pr?.autores.map((a) => [a.nome, a.papeis])).toEqual([['Caio', ['created_branch']]])
  })

  test('approved and rejected, with the reason', () => {
    expect(build({ pedidos: [request()], vereditos: [verdict()] })[0]).toMatchObject({
      estado: 'aprovado',
      veredito: 'approve',
      motivo: 'faz o que diz',
    })
    expect(build({ vereditos: [verdict({ aprovado: false, motivo: 'falta teste' })] })[0]).toMatchObject({
      estado: 'reprovado',
      motivo: 'falta teste',
    })
  })

  test('overdue after 6 hours', () => {
    expect(build({ vereditos: [verdict({ valeAte: now })] })[0]?.estado).toBe('vencido')
  })

  test('no verifier when broto found nobody to verify', () => {
    expect(build({ pedidos: [request({ estado: 'no_candidate', verificadorId: null })] })[0]).toMatchObject({
      estado: 'sem_verificador',
      verificador: null,
    })
  })

  test('an author verdict does not count and new content goes back to waiting', () => {
    expect(build({ vereditos: [verdict({ verificadorId: 'caio', verificador: 'Caio' })] })[0]?.estado).toBe(
      'esperando',
    )
    const fresh = request({ id: 'pd2', patchId: 'p2', criadoEm: now, atualizadoEm: now })
    expect(build({ vereditos: [verdict()], pedidos: [fresh] })[0]).toMatchObject({
      estado: 'esperando',
      patchId: 'p2',
    })
  })
})
