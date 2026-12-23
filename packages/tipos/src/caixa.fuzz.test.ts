import { describe, expect, test } from 'bun:test'
import fc from 'fast-check'
import type { Agente } from './agente'
import { type DadosCaixa, type ItemCaixa, montaCaixa } from './caixa'
import type { Conversa, Mensagem } from './conversa'

const DESDE = 1_000_000
const pessoa = { id: 'p1', nome: 'Enrick Santos' }

const conversas = [
  { id: 'c1', tipo: 'channel', nome: 'geral', agenteId: null },
  { id: 'c2', tipo: 'channel', nome: 'tarefas', agenteId: null },
] as unknown as Conversa[]

const autor = fc.constantFrom(
  { autorTipo: 'agent', autorId: 'a1' },
  { autorTipo: 'agent', autorId: 'a2' },
  { autorTipo: 'person', autorId: 'p1' },
  { autorTipo: 'person', autorId: 'p2' },
) as fc.Arbitrary<Pick<Mensagem, 'autorTipo' | 'autorId'>>

const texto = fc.constantFrom('ok', 'feito', '@enrick olha', '@Enrick', 'oi @santos', '@outro')

const mensagem = (partes: fc.Arbitrary<Mensagem['partes']>) =>
  fc.record({
    conversaId: fc.constantFrom('c1', 'c2'),
    threadId: fc.constantFrom(null, 't1', 't2', 't3'),
    autor,
    texto,
    partes,
    criadoEm: fc.integer({ min: DESDE - 5, max: DESDE + 5 }),
  })

const escolhas = fc.record({ respondida: fc.boolean() }).map(({ respondida }) => [
  {
    tipo: 'escolhas' as const,
    pergunta: 'Qual?',
    opcoes: ['a', 'b'],
    ...(respondida ? { resposta: { pessoaId: 'p1', opcao: 0, em: DESDE } } : {}),
  },
])

const comIds = (prefixo: string, lista: { autor: Pick<Mensagem, 'autorTipo' | 'autorId'> }[]) =>
  lista.map(({ autor: a, ...m }, i) => ({ ...m, ...a, id: `${prefixo}${i}`, execucaoId: null }) as Mensagem)

const dados = fc
  .record({
    perguntas: fc.array(mensagem(escolhas), { maxLength: 12 }),
    threads: fc.array(mensagem(fc.constant([])), { maxLength: 12 }),
    mensagens: fc.array(mensagem(fc.constant([])), { maxLength: 12 }),
  })
  .map(
    (x): DadosCaixa => ({
      pessoa,
      agentes: [{ id: 'a1', nome: 'Lia' } as Agente, { id: 'a2', nome: 'Max' } as Agente],
      conversas,
      pessoas: [pessoa, { id: 'p2', nome: 'Ana' }],
      aprovacoes: [],
      execucoes: [],
      entregas: [],
      tarefas: [],
      paginas: [],
      perguntas: comIds('pg', x.perguntas),
      threads: comIds('th', x.threads),
      mensagens: comIds('mn', x.mensagens),
      desde: DESDE,
    }),
  )

const daPessoa = (m: Mensagem) => m.autorTipo === 'person' && m.autorId === pessoa.id
const lugar = (m: Mensagem) => `${m.conversaId}|${m.threadId ?? ''}|${m.autorId}`
const aberta = (m: Mensagem) => m.partes.some((p) => p.tipo === 'escolhas' && !p.resposta)
const doTipo = (itens: ItemCaixa[], tipo: ItemCaixa['tipo']) => itens.filter((i) => i.tipo === tipo)
const mencionaAPessoa = (t: string) => /@(enrick|enricksantos)(?![\p{L}\d_-])/iu.test(t)

describe('inbox fuzz', () => {
  test('each item has a unique key and pending ones come first, newest to oldest', () => {
    fc.assert(
      fc.property(dados, (d) => {
        const itens = montaCaixa(d)
        expect(new Set(itens.map((i) => i.chave)).size).toBe(itens.length)
        for (let i = 1; i < itens.length; i++) {
          const a = itens[i - 1] as ItemCaixa
          const b = itens[i] as ItemCaixa
          expect(Number(a.pendente) > Number(b.pendente) || (a.pendente === b.pendente && a.em >= b.em)).toBe(
            true,
          )
        }
      }),
    )
  })

  test('of the open questions, only the newest of each author in each place stays', () => {
    fc.assert(
      fc.property(dados, (d) => {
        const abertas = (d.perguntas ?? []).filter(aberta)
        const itens = doTipo(montaCaixa(d), 'pergunta')
        const lugares = new Set(abertas.map(lugar))
        const lugaresNaCaixa = new Set(
          itens.map((i) => lugar(abertas.find((m) => `pg:${m.id}` === i.chave) as Mensagem)),
        )
        expect(lugaresNaCaixa).toEqual(lugares)
        for (const i of itens) {
          const m = abertas.find((x) => `pg:${x.id}` === i.chave) as Mensagem
          const maisNova = Math.max(...abertas.filter((x) => lugar(x) === lugar(m)).map((x) => x.criadoEm))
          expect(m.criadoEm).toBe(maisNova)
        }
      }),
    )
  })

  test('the replies of a thread become a single item, with the last reply', () => {
    fc.assert(
      fc.property(dados, (d) => {
        const contam = (d.threads ?? []).filter(
          (m) => m.threadId && m.criadoEm >= d.desde && !daPessoa(m) && !mencionaAPessoa(m.texto),
        )
        const itens = doTipo(montaCaixa(d), 'thread')
        expect(itens.map((i) => i.alvo.tela === 'conversa' && i.alvo.threadId).sort()).toEqual(
          [...new Set(contam.map((m) => m.threadId))].sort(),
        )
        for (const i of itens) {
          const daThread = contam.filter((m) => i.alvo.tela === 'conversa' && m.threadId === i.alvo.threadId)
          expect(i.em).toBe(Math.max(...daThread.map((m) => m.criadoEm)))
        }
      }),
    )
  })

  test('a mention only gets in if it cites the person, since the date and not written by them', () => {
    fc.assert(
      fc.property(dados, (d) => {
        const esperadas = d.mensagens
          .filter((m) => m.criadoEm >= d.desde && !daPessoa(m) && mencionaAPessoa(m.texto))
          .map((m) => `mn:${m.id}`)
          .sort()
        expect(
          doTipo(montaCaixa(d), 'mencao')
            .map((i) => i.chave)
            .sort(),
        ).toEqual(esperadas)
      }),
    )
  })

  test('the order of the lists does not change what gets into the inbox', () => {
    fc.assert(
      fc.property(dados, (d) => {
        const invertido: DadosCaixa = {
          ...d,
          perguntas: [...(d.perguntas ?? [])].reverse(),
          threads: [...(d.threads ?? [])].reverse(),
          mensagens: [...d.mensagens].reverse(),
        }
        const chaves = (x: DadosCaixa) =>
          montaCaixa(x)
            .map((i) => i.chave)
            .sort()
        expect(chaves(invertido)).toEqual(chaves(d))
      }),
    )
  })
})
