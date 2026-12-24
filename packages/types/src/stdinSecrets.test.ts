import { expect, test } from 'bun:test'
import { join } from 'node:path'
import { moveSecretsToStdin, readStdinSecrets } from './stdinSecrets'

const secret = 'fake-secret-only-for-this-test'

test('secrets leave the environment and travel on stdin', () => {
  const full = { PATH: '/usr/bin', BROTO_SECRET: secret, APP_TOKEN: 'a' }
  const { env, input } = moveSecretsToStdin(full, 'linux')
  expect(env).toEqual({ PATH: '/usr/bin', BROTO_STDIN_SECRETS: '1' })
  expect(readStdinSecrets(env, () => input)).toEqual({ BROTO_SECRET: secret, APP_TOKEN: 'a' })
  expect(env).toEqual({ PATH: '/usr/bin' })
})

test('on Windows the keys stay in the environment and nothing is read from stdin', () => {
  const full = { PATH: 'C:', BROTO_SECRET: secret }
  const { env, input } = moveSecretsToStdin(full, 'win32')
  expect(env).toEqual(full)
  expect(input).toBe('')
  expect(readStdinSecrets(env, () => input)).toEqual({})
})

test('without the marker stdin is not read', () => {
  const read = () => {
    throw new Error('stdin was read')
  }
  expect(readStdinSecrets({ PATH: '/usr/bin' }, read)).toEqual({})
})

test.skipIf(process.platform === 'win32')(
  'another process does not see the secret in the child environment',
  async () => {
    const script = `
      import { readStdinSecrets } from ${JSON.stringify(join(import.meta.dir, 'stdinSecrets.ts'))}
      const got = readStdinSecrets(process.env)
      console.log(got.BROTO_SECRET.length)
      setInterval(() => {}, 1000)
    `
    const { env, input } = moveSecretsToStdin({ PATH: process.env.PATH, BROTO_SECRET: secret })
    const child = Bun.spawn([process.execPath, '-e', script], {
      env,
      stdin: Buffer.from(input),
      stdout: 'pipe',
    })
    try {
      const first = await child.stdout.getReader().read()
      expect(new TextDecoder().decode(first.value).trim()).toBe(String(secret.length))
      const seen = Bun.spawnSync(['ps', 'eww', '-p', String(child.pid)]).stdout.toString()
      expect(seen).toContain('PATH=')
      expect(seen).not.toContain(secret)
    } finally {
      child.kill()
    }
  },
)
