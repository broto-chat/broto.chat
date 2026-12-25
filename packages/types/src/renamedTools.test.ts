import { expect, test } from 'bun:test'
import { normalizersOf, RENAMED_GROUPS, RENAMED_TOOLS } from './renamedTools'

const n = normalizersOf(
  { mover_tarefa: 'move_task', ler_arquivo: 'read_file' },
  { arquivos: 'files', tarefas: 'tasks' },
)

test('an old tool or group name becomes the new one and anything else stays', () => {
  expect(n.englishTool('mover_tarefa')).toBe('move_task')
  expect(n.englishTool('move_task')).toBe('move_task')
  expect(n.englishTool('git__create_issue')).toBe('git__create_issue')
  expect(n.englishTool('constructor')).toBe('constructor')
  expect(n.englishGroup('arquivos')).toBe('files')
  expect(n.englishGroup('app:k1')).toBe('app:k1')
  expect(n.englishGroup('web')).toBe('web')
})

test('lists, rule targets and group keys are read through the same map', () => {
  expect(n.englishToolList(['mover_tarefa', 'move_task', 'ler_arquivo', 'x__y'])).toEqual([
    'move_task',
    'read_file',
    'x__y',
  ])
  expect(n.englishRuleTarget<string>('ferramenta:mover_tarefa')).toBe('ferramenta:move_task')
  expect(n.englishRuleTarget<string>('cat:tarefas')).toBe('cat:tarefas')
  expect(n.englishRules([{ alvo: 'ferramenta:ler_arquivo', decisao: 'negar' }])).toEqual([
    { alvo: 'ferramenta:read_file', decisao: 'negar' },
  ])
  expect(n.englishGroupKeys({ arquivos: 'write', web: 'read', 'app:k1': 'none' })).toEqual({
    files: 'write',
    web: 'read',
    'app:k1': 'none',
  })
  expect(n.englishGroupKeys({ arquivos: 'none', files: 'write' })).toEqual({ files: 'write' })
})

test('no new name is also an old name', () => {
  for (const map of [RENAMED_TOOLS, RENAMED_GROUPS])
    for (const fresh of Object.values(map)) expect(Object.keys(map)).not.toContain(fresh)
})
