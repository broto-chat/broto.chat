import { expect, test } from 'bun:test'
import type { Approval, InboxItem } from '@broto/types'
import { destination } from './destination'

const approval = (extra: Partial<Approval>) =>
  ({ id: 'a1', estado: 'pending', ferramenta: 'terminal', conversaId: null, ...extra }) as Approval

const open = (alvo: InboxItem['alvo'], approvals: Approval[] = []) => destination({ alvo }, approvals)

const request: InboxItem['alvo'] = { tela: 'aprovar', aprovacaoId: 'a1' }
const onComputer = { kind: 'computer', hint: 'inbox.opensOnComputer' } as const
const answerOnComputer = { kind: 'computer', hint: 'inbox.answerOnComputer' } as const

test('conversations and tasks open on the phone', () => {
  expect(open({ tela: 'conversa', conversaId: 'c1' })).toEqual({ kind: 'conversation', id: 'c1' })
  expect(open({ tela: 'tarefa', tarefaId: 't1' })).toEqual({ kind: 'task', id: 't1' })
})

test('a failed run without conversation or task opens no empty screen', () => {
  expect(open({ tela: 'tarefa', tarefaId: '' })).toEqual(onComputer)
})

test('deliveries, wiki, server and operation say they only open on the computer', () => {
  expect(open({ tela: 'entrega', entregaId: 'd1' })).toEqual(onComputer)
  expect(open({ tela: 'wiki', paginaId: 'p1' })).toEqual(onComputer)
  expect(open({ tela: 'servidor' })).toEqual(onComputer)
  expect(open({ tela: 'operacao' })).toEqual(onComputer)
})

test('a request with a conversation opens it', () => {
  expect(open(request, [approval({ conversaId: 'c1' })])).toEqual({ kind: 'conversation', id: 'c1' })
})

test('a request without a conversation is answered on the card or says where', () => {
  expect(open(request, [approval({})])).toEqual({ kind: 'here' })
  expect(open(request, [approval({ ferramenta: 'perguntar' })])).toEqual(answerOnComputer)
  expect(open(request, [approval({ reservada: true })])).toEqual(answerOnComputer)
  expect(open(request)).toEqual(answerOnComputer)
})
