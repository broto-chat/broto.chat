import { expect, test } from 'bun:test'
import { ClaudeCodeVersions, textVersion } from './claudeCodeVersion'

const response = (body: unknown, ok = true) => Promise.resolve({ ok, json: () => Promise.resolve(body) })

test('reads the version from the claude --version text', () => {
  expect(textVersion('2.1.348 (Claude Code)')).toBe('2.1.348')
  expect(textVersion('no version')).toBeNull()
})

test('installed behind the newest is outdated', async () => {
  const v = new ClaudeCodeVersions(
    'claude',
    async () => ({ codigo: 0, saida: '2.1.348 (Claude Code)' }),
    () => response({ latest: '2.1.352' }),
  )
  expect(await v.state()).toEqual({ instalada: '2.1.348', maisNova: '2.1.352', atrasada: true })
})

test('without claude installed, nothing to update', async () => {
  const v = new ClaudeCodeVersions(
    'claude',
    async () => {
      throw new Error('does not exist')
    },
    () => response({ latest: '2.1.352' }),
  )
  expect(await v.state()).toEqual({ instalada: null, maisNova: '2.1.352', atrasada: false })
})

test('registry down keeps the last known version and queries again only after 6 h', async () => {
  let now = 0
  let searches = 0
  let outside = false
  const v = new ClaudeCodeVersions(
    'claude',
    async () => ({ codigo: 0, saida: '2.1.352' }),
    () => {
      searches++
      return outside ? Promise.reject(new Error('offline')) : response({ latest: '2.1.352' })
    },
    () => now,
  )
  await v.state()
  await v.state()
  expect(searches).toBe(1)
  outside = true
  now = 7 * 3_600_000
  expect((await v.state()).maisNova).toBe('2.1.352')
  expect(searches).toBe(2)
})

test('updating runs claude update and rereads the version', async () => {
  const commands: string[][] = []
  let version = '2.1.348'
  const v = new ClaudeCodeVersions(
    'claude',
    async (argv) => {
      commands.push(argv)
      if (argv[1] === 'update') version = '2.1.352'
      return { codigo: 0, saida: version }
    },
    () => response({ latest: '2.1.352' }),
  )
  expect((await v.state()).atrasada).toBe(true)
  expect(await v.update()).toMatchObject({ instalada: '2.1.352', atrasada: false })
  expect(commands.map((c) => c[1])).toEqual(['--version', 'update', '--version'])
})

test('failing update returns the end of the output as an error', async () => {
  const v = new ClaudeCodeVersions(
    'claude',
    async (argv) =>
      argv[1] === 'update'
        ? { codigo: 1, saida: 'no permission on the folder' }
        : { codigo: 0, saida: '2.1.348' },
    () => response({ latest: '2.1.352' }),
  )
  await expect(v.update()).rejects.toThrow('no permission on the folder')
})
