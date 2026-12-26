import { expect, test } from 'bun:test'
import { currentPagePath, currentPhonePath } from './renamedPages'

test('old page paths become the English ones, with and without the workspace', () => {
  expect(currentPagePath('/caixa')).toBe('/inbox')
  expect(currentPagePath('/w/ws1/caixa')).toBe('/w/ws1/inbox')
  expect(currentPagePath('/w/ws1')).toBe('/w/ws1')
  expect(currentPagePath('/')).toBe('/')
  expect(currentPagePath('/w/ws1/ajustes/conta')).toBe('/w/ws1/settings/account')
  expect(currentPagePath('/w/ws1/ajustes/ia/uso')).toBe('/w/ws1/settings/ai/usage')
  expect(currentPagePath('/w/ws1/ajustes/apps/c/cx-github')).toBe('/w/ws1/settings/apps/c/cx-github')
  expect(currentPagePath('/w/ws1/ajustes/pessoas/convites')).toBe('/w/ws1/settings/people/invites')
  expect(currentPagePath('/w/ws1/ajustes/geral')).toBe('/w/ws1/settings/general')
  expect(currentPagePath('/w/ws1/reunioes/reuniao-1')).toBe('/w/ws1/meetings/reuniao-1')
  expect(currentPagePath('/w/ws1/equipe/organograma/p1')).toBe('/w/ws1/team/org-chart/p1')
  expect(currentPagePath('/w/ws1/trabalho/operacao')).toBe('/w/ws1/work/operation')
  expect(currentPagePath('/w/ws1/trabalho/entregas')).toBe('/w/ws1/work/deliverables')
  expect(currentPagePath('/w/ws1/biblioteca/wiki/pg1')).toBe('/w/ws1/library/wiki/pg1')
  expect(currentPagePath('/w/ws1/a/ag-seiva/cerebro')).toBe('/w/ws1/a/ag-seiva/brain')
  expect(currentPagePath('/w/ws1/c/cv1/t/th1')).toBe('/w/ws1/c/cv1/t/th1')
  expect(currentPagePath('/w/ws1/novo/modelo-x')).toBe('/w/ws1/new/modelo-x')
  expect(currentPagePath('/uso')).toBe('/usage')
  expect(currentPagePath('/convite/tok')).toBe('/invite/tok')
  expect(currentPagePath('/redefinir-senha#t=abc')).toBe('/reset-password#t=abc')
  expect(currentPagePath('/parear#bilhete=x')).toBe('/pair#bilhete=x')
  expect(currentPagePath('http://broto.test/entrar?erro=failed')).toBe(
    'http://broto.test/sign-in?erro=failed',
  )
})

test('query, hash and the origin are kept', () => {
  expect(currentPagePath('/w/ws1/ajustes/conta?login=ok#x')).toBe('/w/ws1/settings/account?login=ok#x')
  expect(currentPagePath('https://broto.test/w/ws1/reunioes?agenda=ligada')).toBe(
    'https://broto.test/w/ws1/meetings?agenda=ligada',
  )
  expect(currentPagePath('/caixa?x=1')).toBe('/inbox?x=1')
})

test('a new path, an unknown path and something that is not a path stay as they are', () => {
  for (const p of [
    '/w/ws1/inbox',
    '/w/ws1/settings/ai/usage',
    '/w/ws1/team/org-chart/p1',
    '/w/ws1/a/ag/overview',
    '/api/w/ws1/agents',
    '/assets/x.js',
    '//evil.test/caixa',
    'caixa',
    '',
    'mailto:a@b.c',
    '/constructor',
    '/__proto__/x',
  ])
    expect(currentPagePath(p)).toBe(p)
})

test('running it twice changes nothing more', () => {
  for (const p of ['/w/w/ajustes/ia/agentes', '/trabalho/agentes', '/w/ws/equipe/mapa', '/ajustes/uso'])
    expect(currentPagePath(currentPagePath(p))).toBe(currentPagePath(p))
})

test('old phone routes and deep links become the English ones', () => {
  expect(currentPhonePath('/caixa')).toBe('/inbox')
  expect(currentPhonePath('/conversa/c1')).toBe('/conversation/c1')
  expect(currentPhonePath('/agente/a1')).toBe('/agent/a1')
  expect(currentPhonePath('/tela/a1')).toBe('/screen/a1')
  expect(currentPhonePath('/tarefa/t1?x=1')).toBe('/task/t1?x=1')
  expect(currentPhonePath('/entrar')).toBe('/sign-in')
  expect(currentPhonePath('broto://conversa/c1')).toBe('broto://conversation/c1')
  expect(currentPhonePath('broto://caixa')).toBe('broto://inbox')
  expect(currentPhonePath('broto:///tarefas')).toBe('broto:///tasks')
  expect(currentPhonePath('/menu')).toBe('/menu')
  expect(currentPhonePath('/')).toBe('/')
  expect(currentPhonePath('https://x.test/caixa')).toBe('https://x.test/caixa')
  expect(currentPhonePath('/inbox')).toBe('/inbox')
  expect(currentPhonePath('//caixa')).toBe('//caixa')
})
