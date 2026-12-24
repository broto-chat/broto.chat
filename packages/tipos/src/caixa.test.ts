/** ADR 0086: a caixa traz o que espera a pessoa (perguntas, enquetes) e as conversas que importam. */
import { describe, expect, test } from 'bun:test'
import type { Agente } from './agente'
import { type DadosCaixa, montaCaixa } from './caixa'
import type { Conversa, Mensagem } from './conversa'
import type { Aprovacao, Execucao } from './execucao'
import { usaIdiomaNosTestes } from './idiomaNosTestes'
import type { PaginaWiki } from './memoria'
import type { Tarefa } from './tarefa'

usaIdiomaNosTestes('pt-BR')

const agora = Date.now()
const sol = { id: 'a1', nome: 'Sol' } as Agente
const canal = { id: 'c1', tipo: 'canal', nome: 'tarefas', agenteId: null } as unknown as Conversa
const direta = {
  id: 'c2',
  tipo: 'direta',
  nome: '',
  agenteId: 'a1',
  naoLidas: 2,
  ultimaEm: agora - 1000,
  previa: { texto: 'Status das tarefas', autorTipo: 'agente', autorId: 'a1' },
} as unknown as Conversa

const msg = (m: Partial<Mensagem>): Mensagem =>
  ({
    id: 'm',
    conversaId: 'c1',
    threadId: null,
    autorTipo: 'agente',
    autorId: 'a1',
    texto: '',
    partes: [],
    criadoEm: agora - 5000,
    ...m,
  }) as Mensagem

const base = (extra: Partial<DadosCaixa>): DadosCaixa => ({
  pessoa: { id: 'p1', nome: 'Enrick Santos' },
  agentes: [sol],
  conversas: [canal, direta],
  pessoas: [{ id: 'p1', nome: 'Enrick Santos' }],
  aprovacoes: [],
  mensagens: [],
  execucoes: [],
  entregas: [],
  tarefas: [],
  paginas: [],
  desde: agora - 14 * 86_400_000,
  ...extra,
})

describe('buildInbox: what is waiting for you', () => {
  test('a question with options and no answer waits, with the action and the place', () => {
    const itens = montaCaixa(
      base({
        perguntas: [
          msg({
            id: 'q1',
            texto: 'Posso seguir?',
            partes: [{ tipo: 'escolhas', pergunta: 'Qual caminho?', opcoes: ['A', 'B'] }],
          }),
          msg({
            id: 'q2',
            partes: [
              {
                tipo: 'escolhas',
                pergunta: 'Já respondida',
                opcoes: ['A'],
                resposta: { pessoaId: 'p1', opcao: 0, em: agora },
              },
            ],
          }),
        ],
      }),
    )
    const q = itens.find((i) => i.tipo === 'pergunta')
    expect(itens.filter((i) => i.tipo === 'pergunta')).toHaveLength(1)
    expect(q?.pendente).toBe(true)
    expect(q?.titulo).toBe('Qual caminho?')
    expect(q?.onde).toBe('#tarefas')
    expect(q?.acao).toEqual({ tipo: 'escolhas', mensagemId: 'q1', opcoes: ['A', 'B'] })
  })

  test('the agent asked again in the same conversation: only the newest question waits', () => {
    const pergunta = (id: string, em: number, conversaId = 'c1') =>
      msg({ id, conversaId, criadoEm: em, partes: [{ tipo: 'escolhas', pergunta: id, opcoes: ['A'] }] })
    const itens = montaCaixa(
      base({
        perguntas: [
          pergunta('velha', agora - 9000),
          pergunta('nova', agora - 1000),
          pergunta('outra', agora - 9000, 'c2'),
        ],
      }),
    )
    expect(
      itens
        .filter((i) => i.tipo === 'pergunta')
        .map((i) => i.titulo)
        .sort(),
    ).toEqual(['nova', 'outra'])
  })

  test('an open poll waits only for whoever has not voted', () => {
    const enquete = (votos: Record<string, number[]>) =>
      msg({
        id: 'e1',
        partes: [
          {
            tipo: 'enquete',
            pergunta: 'Qual nome?',
            opcoes: ['X', 'Y'],
            multipla: false,
            votos,
            fechaEm: agora + 1e6,
            fechada: false,
          },
        ],
      })
    expect(montaCaixa(base({ enquetes: [enquete({})] })).find((i) => i.tipo === 'enquete')?.pendente).toBe(
      true,
    )
    expect(montaCaixa(base({ enquetes: [enquete({ p1: [0] })] })).some((i) => i.tipo === 'enquete')).toBe(
      false,
    )
  })

  test('what is waiting comes before the rest', () => {
    const itens = montaCaixa(
      base({
        perguntas: [
          msg({
            id: 'q1',
            criadoEm: agora - 9e6,
            partes: [{ tipo: 'escolhas', pergunta: 'P?', opcoes: ['A'] }],
          }),
        ],
      }),
    )
    expect(itens[0]?.tipo).toBe('pergunta')
  })
})

describe('buildInbox: conversations', () => {
  test('an unread direct message becomes one line per conversation', () => {
    const d = montaCaixa(base({})).find((i) => i.tipo === 'direta')
    expect(d?.titulo).toBe('Sol mandou 2 mensagens')
    expect(d?.texto).toBe('Status das tarefas')
    expect(d?.pendente).toBe(false)
  })

  test('replies in a thread become one line; whoever tagged the person stays only as a mention', () => {
    const itens = montaCaixa(
      base({
        threads: [
          msg({ id: 'r1', threadId: 't1', texto: 'feito', criadoEm: agora - 3000 }),
          msg({ id: 'r2', threadId: 't1', texto: 'subiu o PR', criadoEm: agora - 2000 }),
          msg({ id: 'r3', threadId: 't2', texto: '@enrick olha isso', criadoEm: agora - 1000 }),
          msg({ id: 'r4', threadId: 't1', autorTipo: 'pessoa', autorId: 'p1', texto: 'valeu' }),
        ],
      }),
    )
    const th = itens.filter((i) => i.tipo === 'thread')
    expect(th).toHaveLength(1)
    expect(th[0]?.texto).toBe('subiu o PR')
    expect(th[0]?.titulo).toContain('2 respostas')
    expect(th[0]?.alvo).toEqual({ tela: 'conversa', conversaId: 'c1', threadId: 't1' })
  })
})

describe('buildInbox: key and window', () => {
  const tarefa = {
    id: 't1',
    numero: 7,
    titulo: 'Revisar contrato',
    estado: 'review',
    agenteId: 'a1',
    provas: [],
    atualizadoEm: agora - 30 * 86_400_000,
  } as unknown as Tarefa
  const aprovacao = {
    id: 'ap1',
    estado: 'pending',
    titulo: 'Mandar e-mail',
    resumo: 'para o cliente',
    agenteId: 'a1',
    conversaId: null,
    criadoEm: agora - 30 * 86_400_000,
  } as unknown as Aprovacao

  test('the same fact gives the same key, so read and archived do not come back', () => {
    const dados = base({ tarefas: [tarefa], aprovacoes: [aprovacao] })
    expect(montaCaixa(dados).map((i) => i.chave)).toEqual(montaCaixa(dados).map((i) => i.chave))
    expect(montaCaixa(dados).map((i) => i.chave)).toContain('ap:ap1')
  })

  test('pending ok and review requests get in even before the window; the rest do not', () => {
    const itens = montaCaixa(
      base({
        tarefas: [tarefa],
        aprovacoes: [aprovacao],
        mensagens: [msg({ id: 'velha', texto: '@enrick olha', criadoEm: agora - 30 * 86_400_000 })],
      }),
    )
    expect(itens.map((i) => i.tipo).sort()).toEqual(['aprovacao', 'direta', 'revisao'])
  })

  test('the wiki only gets in when an agent touches it', () => {
    const pagina = (editorTipo: string) =>
      ({
        id: `p-${editorTipo}`,
        titulo: editorTipo,
        editorTipo,
        editorId: editorTipo === 'agente' ? 'a1' : 'p2',
        criadoEm: agora - 1000,
        atualizadoEm: agora - 1000,
      }) as unknown as PaginaWiki
    const itens = montaCaixa(base({ paginas: [pagina('agente'), pagina('pessoa')] }))
    expect(itens.filter((i) => i.tipo === 'wiki').map((i) => i.titulo)).toEqual(['agente'])
  })
})

describe('inbox: failed runs', () => {
  const falhou = (e: Partial<Execucao>) =>
    montaCaixa(
      base({
        conversas: [],
        execucoes: [
          {
            id: 'e1',
            agenteId: 'a1',
            titulo: 'Resumo',
            estado: 'failed',
            atualizadoEm: agora,
            ...e,
          } as Execucao,
        ],
      }),
    )[0]
  test('carries the account error and the technical detail', () => {
    const erroConta = { codigo: 'login_expirado', conta: 'Claude Code' } as const
    const i = falhou({ erro: 'O login venceu', erroConta })
    expect(i).toMatchObject({ tipo: 'falha', erroConta, detalhe: 'O login venceu' })
  })
  test('an old item with raw output shows clean text and leaves the rest in the detail', () => {
    const i = falhou({ erro: 'Codex saiu com 2: {"session_id":"x","result":"not logged in"}' })
    expect(i?.texto).toMatch(/^Resumo: /)
    expect(i?.texto).not.toMatch(/[{}]|session_id/)
    expect(i?.detalhe).toContain('session_id')
    expect(i?.erroConta).toBeUndefined()
  })
  test('a short readable error has no detail to open', () => {
    expect(falhou({ erro: 'Deu ruim' })).toMatchObject({ texto: 'Resumo: Deu ruim' })
    expect(falhou({ erro: 'Deu ruim' })?.detalhe).toBeUndefined()
  })
})
