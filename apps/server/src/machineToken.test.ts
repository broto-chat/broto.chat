import { describe, expect, test } from 'bun:test'
import { Db } from '@broto/db'
import type { Machine } from '@broto/types'
import { CentralMachines } from './machines'

describe('machine "on this server" (#550)', () => {
  const central = new CentralMachines({
    db: new Db(),
    avisa: () => {},
    enderecoInterno: () => 'http://127.0.0.1:3000',
    dataDir: '/tmp/broto-teste',
  })
  const m = { id: 'maq-1' } as Machine
  const token = 'token-secreto-da-maquina'

  test.skipIf(process.platform === 'win32')(
    'the token goes on stdin, never in the arguments or the environment',
    () => {
      const { cmd, env, input } = central.serverCommand(m, token)
      expect(cmd.join(' ')).not.toContain(token)
      expect(cmd).not.toContain('--token')
      expect(JSON.stringify(env)).not.toContain(token)
      expect(JSON.parse(input)).toEqual({ BROTO_TOKEN: token })
    },
  )

  test.skipIf(process.platform === 'win32')(
    'the server environment does not leak a secret to the machine (#716)',
    () => {
      const origin = {
        PATH: '/usr/bin',
        HOME: '/home/broto',
        LC_ALL: 'pt_BR.UTF-8',
        BROTO_SECRET: 'x'.repeat(40),
        APP_TOKEN: 'app',
        SMTP_URL: 'smtp://u:p@h',
        OPENAI_API_KEY: 'sk-1',
        ANTHROPIC_API_KEY: 'sk-2',
        GITHUB_TOKEN: 'gh',
      }
      const { env } = central.serverCommand(m, token, origin)
      expect(env).toEqual({
        PATH: '/usr/bin',
        HOME: '/home/broto',
        LC_ALL: 'pt_BR.UTF-8',
        BROTO_STDIN_SECRETS: '1',
      })
      expect(JSON.stringify(env)).not.toContain('sk-')
    },
  )

  test('the docker client finds the daemon, but without a server secret', () => {
    const env = central.dockerEnvironment(token, {
      PATH: '/usr/bin',
      DOCKER_HOST: 'unix:///run/docker.sock',
      DOCKER_CONTEXT: 'colima',
      BROTO_SECRET: 'x'.repeat(40),
      OPENAI_API_KEY: 'sk-1',
    })
    expect(env).toEqual({
      PATH: '/usr/bin',
      DOCKER_HOST: 'unix:///run/docker.sock',
      DOCKER_CONTEXT: 'colima',
      BROTO_TOKEN: token,
    })
  })

  test('with the compiled program too', () => {
    const other = new CentralMachines({
      db: new Db(),
      avisa: () => {},
      enderecoInterno: () => 'http://127.0.0.1:3000',
      dataDir: '/tmp/broto-teste',
      programaMaquina: '/opt/broto/maquina',
    })
    const { cmd } = other.serverCommand(m, token)
    expect(cmd[0]).toBe('/opt/broto/maquina')
    expect(cmd.join(' ')).not.toContain(token)
  })
})
