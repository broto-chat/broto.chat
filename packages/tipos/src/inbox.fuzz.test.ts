import { describe, expect, test } from 'bun:test'
import fc from 'fast-check'
import type { Agent } from './agent'
import type { Conversation, Message } from './conversation'
import { buildInbox, type InboxData, type InboxItem } from './inbox'

const SINCE = 1_000_000
const person = { id: 'p1', nome: 'Enrick Santos' }

const conversations = [
  { id: 'c1', tipo: 'channel', nome: 'geral', agenteId: null },
  { id: 'c2', tipo: 'channel', nome: 'tarefas', agenteId: null },
] as unknown as Conversation[]

const author = fc.constantFrom(
  { autorTipo: 'agent', autorId: 'a1' },
  { autorTipo: 'agent', autorId: 'a2' },
  { autorTipo: 'person', autorId: 'p1' },
  { autorTipo: 'person', autorId: 'p2' },
) as fc.Arbitrary<Pick<Message, 'autorTipo' | 'autorId'>>

const text = fc.constantFrom('ok', 'feito', '@enrick olha', '@Enrick', 'oi @santos', '@outro')

const message = (parts: fc.Arbitrary<Message['partes']>) =>
  fc.record({
    conversaId: fc.constantFrom('c1', 'c2'),
    threadId: fc.constantFrom(null, 't1', 't2', 't3'),
    autor: author,
    texto: text,
    partes: parts,
    criadoEm: fc.integer({ min: SINCE - 5, max: SINCE + 5 }),
  })

const choices = fc.record({ respondida: fc.boolean() }).map(({ respondida }) => [
  {
    tipo: 'choices' as const,
    pergunta: 'Qual?',
    opcoes: ['a', 'b'],
    ...(respondida ? { resposta: { pessoaId: 'p1', opcao: 0, em: SINCE } } : {}),
  },
])

const withIds = (prefix: string, list: { autor: Pick<Message, 'autorTipo' | 'autorId'> }[]) =>
  list.map(({ autor: a, ...m }, i) => ({ ...m, ...a, id: `${prefix}${i}`, execucaoId: null }) as Message)

const data = fc
  .record({
    perguntas: fc.array(message(choices), { maxLength: 12 }),
    threads: fc.array(message(fc.constant([])), { maxLength: 12 }),
    mensagens: fc.array(message(fc.constant([])), { maxLength: 12 }),
  })
  .map(
    (x): InboxData => ({
      pessoa: person,
      agentes: [{ id: 'a1', nome: 'Lia' } as Agent, { id: 'a2', nome: 'Max' } as Agent],
      conversas: conversations,
      pessoas: [person, { id: 'p2', nome: 'Ana' }],
      aprovacoes: [],
      execucoes: [],
      entregas: [],
      tarefas: [],
      paginas: [],
      perguntas: withIds('pg', x.perguntas),
      threads: withIds('th', x.threads),
      mensagens: withIds('mn', x.mensagens),
      desde: SINCE,
    }),
  )

const ofPerson = (m: Message) => m.autorTipo === 'person' && m.autorId === person.id
const place = (m: Message) => `${m.conversaId}|${m.threadId ?? ''}|${m.autorId}`
const openItem = (m: Message) => m.partes.some((p) => p.tipo === 'choices' && !p.resposta)
const ofType = (items: InboxItem[], type: InboxItem['tipo']) => items.filter((i) => i.tipo === type)
const mentionAPerson = (t: string) => /@(enrick|enricksantos)(?![\p{L}\d_-])/iu.test(t)

describe('inbox fuzz', () => {
  test('each item has a unique key and pending ones come first, newest to oldest', () => {
    fc.assert(
      fc.property(data, (d) => {
        const items = buildInbox(d)
        expect(new Set(items.map((i) => i.chave)).size).toBe(items.length)
        for (let i = 1; i < items.length; i++) {
          const a = items[i - 1] as InboxItem
          const b = items[i] as InboxItem
          expect(Number(a.pendente) > Number(b.pendente) || (a.pendente === b.pendente && a.em >= b.em)).toBe(
            true,
          )
        }
      }),
    )
  })

  test('of the open questions, only the newest of each author in each place stays', () => {
    fc.assert(
      fc.property(data, (d) => {
        const openItems = (d.perguntas ?? []).filter(openItem)
        const items = ofType(buildInbox(d), 'pergunta')
        const places = new Set(openItems.map(place))
        const inboxPlaces = new Set(
          items.map((i) => place(openItems.find((m) => `pg:${m.id}` === i.chave) as Message)),
        )
        expect(inboxPlaces).toEqual(places)
        for (const i of items) {
          const m = openItems.find((x) => `pg:${x.id}` === i.chave) as Message
          const newer = Math.max(...openItems.filter((x) => place(x) === place(m)).map((x) => x.criadoEm))
          expect(m.criadoEm).toBe(newer)
        }
      }),
    )
  })

  test('the replies of a thread become a single item, with the last reply', () => {
    fc.assert(
      fc.property(data, (d) => {
        const count = (d.threads ?? []).filter(
          (m) => m.threadId && m.criadoEm >= d.desde && !ofPerson(m) && !mentionAPerson(m.texto),
        )
        const items = ofType(buildInbox(d), 'thread')
        expect(items.map((i) => i.alvo.tela === 'conversa' && i.alvo.threadId).sort()).toEqual(
          [...new Set(count.map((m) => m.threadId))].sort(),
        )
        for (const i of items) {
          const ofThread = count.filter((m) => i.alvo.tela === 'conversa' && m.threadId === i.alvo.threadId)
          expect(i.em).toBe(Math.max(...ofThread.map((m) => m.criadoEm)))
        }
      }),
    )
  })

  test('a mention only gets in if it cites the person, since the date and not written by them', () => {
    fc.assert(
      fc.property(data, (d) => {
        const expected = d.mensagens
          .filter((m) => m.criadoEm >= d.desde && !ofPerson(m) && mentionAPerson(m.texto))
          .map((m) => `mn:${m.id}`)
          .sort()
        expect(
          ofType(buildInbox(d), 'mencao')
            .map((i) => i.chave)
            .sort(),
        ).toEqual(expected)
      }),
    )
  })

  test('the order of the lists does not change what gets into the inbox', () => {
    fc.assert(
      fc.property(data, (d) => {
        const inverted: InboxData = {
          ...d,
          perguntas: [...(d.perguntas ?? [])].reverse(),
          threads: [...(d.threads ?? [])].reverse(),
          mensagens: [...d.mensagens].reverse(),
        }
        const keys = (x: InboxData) =>
          buildInbox(x)
            .map((i) => i.chave)
            .sort()
        expect(keys(inverted)).toEqual(keys(d))
      }),
    )
  })
})
