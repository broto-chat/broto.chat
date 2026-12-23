import { expect, test } from 'bun:test'
import type { Agente } from './agente'
import type { Permissao, Setor } from './equipe'
import { agentesVisiveis, escopoDe, setoresVisiveis } from './visibilidade'

const setor = (id: string, responsavelId: string | null = null) =>
  ({ id, responsavelId, substitutoId: null }) as Setor
const ag = (id: string, d: Partial<Agente> = {}) =>
  ({ id, setorId: null, responsavelId: null, criadoPor: null, ...d }) as Agente
const setores = [setor('vendas', 'marina'), setor('produto'), setor('fin')]
const agentes = [
  ag('max', { setorId: 'vendas' }),
  ag('teo', { setorId: 'produto' }),
  ag('rui', { setorId: 'fin' }),
  ag('bia', { responsavelId: 'caio' }),
  ag('seiva'),
]
const quem = (
  pessoaId: string,
  d: { escopo?: 'tudo' | 'setores' | 'proprio' | null; setores?: string[]; p?: Permissao[] } = {},
) => ({
  pessoaId,
  escopo: d.escopo ?? null,
  setores: d.setores ?? [],
  permissoes: new Set<Permissao>(d.p ?? []),
})
const extras = { principalId: 'seiva', nasConversas: [] as string[] }
const ids = (xs: { id: string }[]) => xs.map((x) => x.id).sort()

test('seeing the whole team beats the scope', () => {
  expect(escopoDe(quem('a', { escopo: 'proprio', p: ['equipe.ver_tudo'] }), 'setores')).toBe('tudo')
  expect(escopoDe(quem('a'), 'setores')).toBe('setores')
  expect(escopoDe(quem('a', { escopo: 'proprio' }), 'tudo')).toBe('proprio')
})

test('departments: the ones it joins or leads, plus its own and the main one', () => {
  const caio = quem('caio', { setores: ['produto'] })
  expect(ids(setoresVisiveis(caio, 'setores', setores))).toEqual(['produto'])
  expect(ids(agentesVisiveis(caio, 'setores', agentes, setores, extras))).toEqual(['bia', 'seiva', 'teo'])
  const marina = quem('marina')
  expect(ids(agentesVisiveis(marina, 'setores', agentes, setores, extras))).toEqual(['max', 'seiva'])
})

test('own: only theirs, the main one and whoever is in their conversations', () => {
  const caio = quem('caio', { escopo: 'proprio', setores: ['produto'] })
  expect(setoresVisiveis(caio, 'tudo', setores)).toEqual([])
  expect(
    ids(agentesVisiveis(caio, 'tudo', agentes, setores, { principalId: 'seiva', nasConversas: ['rui'] })),
  ).toEqual(['bia', 'rui', 'seiva'])
})
