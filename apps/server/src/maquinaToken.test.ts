import { describe, expect, test } from 'bun:test'
import { Banco } from '@broto/db'
import type { Machine } from '@broto/tipos'
import { CentralMaquinas } from './maquinas'

describe('machine "on this server" (#550)', () => {
  const central = new CentralMaquinas({
    db: new Banco(),
    avisa: () => {},
    enderecoInterno: () => 'http://127.0.0.1:3000',
    dataDir: '/tmp/broto-teste',
  })
  const m = { id: 'maq-1' } as Machine
  const token = 'token-secreto-da-maquina'

  test('the token goes through the environment, never in the arguments', () => {
    const { cmd, env } = central.comandoNoServidor(m, token)
    expect(cmd.join(' ')).not.toContain(token)
    expect(cmd).not.toContain('--token')
    expect(env.BROTO_TOKEN).toBe(token)
  })

  test('the server environment does not leak a secret to the machine (#716)', () => {
    const origem = {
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
    const { env } = central.comandoNoServidor(m, token, origem)
    expect(env).toEqual({ PATH: '/usr/bin', HOME: '/home/broto', LC_ALL: 'pt_BR.UTF-8', BROTO_TOKEN: token })
    expect(JSON.stringify(env)).not.toContain('sk-')
  })

  test('the docker client finds the daemon, but without a server secret', () => {
    const env = central.ambienteDoDocker(token, {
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
    const outra = new CentralMaquinas({
      db: new Banco(),
      avisa: () => {},
      enderecoInterno: () => 'http://127.0.0.1:3000',
      dataDir: '/tmp/broto-teste',
      programaMaquina: '/opt/broto/maquina',
    })
    const { cmd } = outra.comandoNoServidor(m, token)
    expect(cmd[0]).toBe('/opt/broto/maquina')
    expect(cmd.join(' ')).not.toContain(token)
  })
})
