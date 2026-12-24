import { expect, test } from 'bun:test'
import { skillOriginUrl } from './skillOrigin'

test('the origin links to the file at the imported commit', () => {
  const commit = 'a'.repeat(40)
  expect(skillOriginUrl({ repositorio: 'time/skills', caminho: 'skills/a b/SKILL.md', commit })).toBe(
    `https://github.com/time/skills/blob/${commit}/skills/a%20b/SKILL.md`,
  )
})
