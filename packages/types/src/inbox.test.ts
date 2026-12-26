/** ADR 0086: a caixa traz o que espera a pessoa (perguntas, enquetes) e as conversas que importam. */
import { describe, expect, test } from 'bun:test'
import type { Agent } from './agent'
import type { Conversation, Message } from './conversation'
import { buildInbox, type InboxData } from './inbox'
import type { WikiPage } from './memory'
import type { Approval } from './run'
import type { Task } from './task'
import { useLanguageInTests } from './testLanguage'

useLanguageInTests('pt-BR')

const now = Date.now()
const sol = { id: 'a1', nome: 'Sol' } as Agent
const channel = { id: 'c1', tipo: 'channel', nome: 'tarefas', agenteId: null } as unknown as Conversation
const direct = {
  id: 'c2',
  tipo: 'direct',
  nome: '',
  agenteId: 'a1',
  naoLidas: 2,
  ultimaEm: now - 1000,
  previa: { texto: 'Status das tarefas', autorTipo: 'agent', autorId: 'a1' },
} as unknown as Conversation

const msg = (m: Partial<Message>): Message =>
  ({
    id: 'm',
    conversaId: 'c1',
    threadId: null,
    autorTipo: 'agent',
    autorId: 'a1',
    texto: '',
    partes: [],
    criadoEm: now - 5000,
    ...m,
  }) as Message

const base = (extra: Partial<InboxData>): InboxData => ({
  pessoa: { id: 'p1', nome: 'Enrick Santos' },
  agentes: [sol],
  conversas: [channel, direct],
  pessoas: [{ id: 'p1', nome: 'Enrick Santos' }],
  aprovacoes: [],
  mensagens: [],
  execucoes: [],
  entregas: [],
  tarefas: [],
  paginas: [],
  desde: now - 14 * 86_400_000,
  ...extra,
})

describe('buildInbox: what is waiting for you', () => {
  test('a question with options and no answer waits, with the action and the place', () => {
    const items = buildInbox(
      base({
        perguntas: [
          msg({
            id: 'q1',
            texto: 'Posso seguir?',
            partes: [{ tipo: 'choices', pergunta: 'Qual caminho?', opcoes: ['A', 'B'] }],
          }),
          msg({
            id: 'q2',
            partes: [
              {
                tipo: 'choices',
                pergunta: 'Já respondida',
                opcoes: ['A'],
                resposta: { pessoaId: 'p1', opcao: 0, em: now },
              },
            ],
          }),
        ],
      }),
    )
    const q = items.find((i) => i.tipo === 'pergunta')
    expect(items.filter((i) => i.tipo === 'pergunta')).toHaveLength(1)
    expect(q?.pendente).toBe(true)
    expect(q?.titulo).toBe('Qual caminho?')
    expect(q?.onde).toBe('#tarefas')
    expect(q?.acao).toEqual({ tipo: 'escolhas', mensagemId: 'q1', opcoes: ['A', 'B'] })
  })

  test('the agent asked again in the same conversation: only the newest question waits', () => {
    const question = (id: string, inIn: number, conversationId = 'c1') =>
      msg({
        id,
        conversaId: conversationId,
        criadoEm: inIn,
        partes: [{ tipo: 'choices', pergunta: id, opcoes: ['A'] }],
      })
    const items = buildInbox(
      base({
        perguntas: [
          question('velha', now - 9000),
          question('nova', now - 1000),
          question('outra', now - 9000, 'c2'),
        ],
      }),
    )
    expect(
      items
        .filter((i) => i.tipo === 'pergunta')
        .map((i) => i.titulo)
        .sort(),
    ).toEqual(['nova', 'outra'])
  })

  test('an open poll waits only for whoever has not voted', () => {
    const poll = (votes: Record<string, number[]>) =>
      msg({
        id: 'e1',
        partes: [
          {
            tipo: 'poll',
            pergunta: 'Qual nome?',
            opcoes: ['X', 'Y'],
            multipla: false,
            votos: votes,
            fechaEm: now + 1e6,
            fechada: false,
          },
        ],
      })
    expect(buildInbox(base({ enquetes: [poll({})] })).find((i) => i.tipo === 'enquete')?.pendente).toBe(true)
    expect(buildInbox(base({ enquetes: [poll({ p1: [0] })] })).some((i) => i.tipo === 'enquete')).toBe(false)
  })

  test('what is waiting comes before the rest', () => {
    const items = buildInbox(
      base({
        perguntas: [
          msg({
            id: 'q1',
            criadoEm: now - 9e6,
            partes: [{ tipo: 'choices', pergunta: 'P?', opcoes: ['A'] }],
          }),
        ],
      }),
    )
    expect(items[0]?.tipo).toBe('pergunta')
  })
})

describe('buildInbox: conversations', () => {
  test('an unread direct message becomes one line per conversation', () => {
    const d = buildInbox(base({})).find((i) => i.tipo === 'direta')
    expect(d?.titulo).toBe('Sol mandou 2 mensagens')
    expect(d?.texto).toBe('Status das tarefas')
    expect(d?.pendente).toBe(false)
  })

  test('replies in a thread become one line; whoever tagged the person stays only as a mention', () => {
    const items = buildInbox(
      base({
        threads: [
          msg({ id: 'r1', threadId: 't1', texto: 'feito', criadoEm: now - 3000 }),
          msg({ id: 'r2', threadId: 't1', texto: 'subiu o PR', criadoEm: now - 2000 }),
          msg({ id: 'r3', threadId: 't2', texto: '@enrick olha isso', criadoEm: now - 1000 }),
          msg({ id: 'r4', threadId: 't1', autorTipo: 'person', autorId: 'p1', texto: 'valeu' }),
        ],
      }),
    )
    const th = items.filter((i) => i.tipo === 'thread')
    expect(th).toHaveLength(1)
    expect(th[0]?.texto).toBe('subiu o PR')
    expect(th[0]?.titulo).toContain('2 respostas')
    expect(th[0]?.alvo).toEqual({ tela: 'conversa', conversaId: 'c1', threadId: 't1' })
  })
})

describe('buildInbox: key and window', () => {
  const task = {
    id: 't1',
    numero: 7,
    titulo: 'Revisar contrato',
    estado: 'review',
    agenteId: 'a1',
    provas: [],
    atualizadoEm: now - 30 * 86_400_000,
  } as unknown as Task
  const approval = {
    id: 'ap1',
    estado: 'pending',
    titulo: 'Mandar e-mail',
    resumo: 'para o cliente',
    agenteId: 'a1',
    conversaId: null,
    criadoEm: now - 30 * 86_400_000,
  } as unknown as Approval

  test('the same fact gives the same key, so read and archived do not come back', () => {
    const data = base({ tarefas: [task], aprovacoes: [approval] })
    expect(buildInbox(data).map((i) => i.chave)).toEqual(buildInbox(data).map((i) => i.chave))
    expect(buildInbox(data).map((i) => i.chave)).toContain('ap:ap1')
  })

  test('pending ok and review requests get in even before the window; the rest do not', () => {
    const items = buildInbox(
      base({
        tarefas: [task],
        aprovacoes: [approval],
        mensagens: [msg({ id: 'velha', texto: '@enrick olha', criadoEm: now - 30 * 86_400_000 })],
      }),
    )
    expect(items.map((i) => i.tipo).sort()).toEqual(['aprovacao', 'direta', 'revisao'])
  })

  test('the wiki only gets in when an agent touches it', () => {
    const page = (editorType: string) =>
      ({
        id: `p-${editorType}`,
        titulo: editorType,
        editorTipo: editorType,
        editorId: editorType === 'agent' ? 'a1' : 'p2',
        criadoEm: now - 1000,
        atualizadoEm: now - 1000,
      }) as unknown as WikiPage
    const items = buildInbox(base({ paginas: [page('agent'), page('person')] }))
    expect(items.filter((i) => i.tipo === 'wiki').map((i) => i.titulo)).toEqual(['agent'])
  })
})

describe('inbox: a run that failed on the AI account', () => {
  test('carries the failure code, the provider and when it comes back', () => {
    const execucoes = [
      {
        id: 'e1',
        agenteId: 'a1',
        titulo: 'Answer',
        estado: 'failed',
        erro: 'limit reached',
        accountFailure: { codigo: 'limite_esgotado', provedor: 'Claude', voltaEm: now },
        conversaId: 'c2',
        atualizadoEm: now,
      },
    ] as unknown as InboxData['execucoes']
    const item = buildInbox(base({ execucoes })).find((i) => i.tipo === 'falha')
    expect(item?.erro).toEqual({
      codigo: 'limite_esgotado',
      provedor: 'Claude',
      voltaEm: now,
      detalhe: 'limit reached',
    })
  })
})
