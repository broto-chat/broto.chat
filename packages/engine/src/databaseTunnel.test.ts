import { afterAll, describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import {
  addressWithTunnel,
  knownHostLine,
  readSshTunnel,
  sshArguments,
  withTunnelIfNeeded,
} from './databaseTunnel'

const folder = temporaryFolder('broto-tunel-teste-')
afterAll(() => rmSync(folder, { recursive: true, force: true }))

const HOST_KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOrrTf7lUoZ1b9iVfJzqk3S5c2fQ6c9P1qNq7m0tKZx1'
const BODY = 'b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAtzc2gtZWQyNTUxOQ'.repeat(3)
const MARK = ['OPENSSH', 'PRIVATE', 'KEY'].join(' ')
const KEY = `-----BEGIN ${MARK}-----\n${BODY.match(/.{1,70}/g)?.join('\n')}\n-----END ${MARK}-----`
const VALUE = `ssh://ec2-user@bastion.exemplo.com:2222\nhostkey: ${HOST_KEY}\n${KEY}\n`

function fakeSsh(name: string, body: string) {
  const ts = join(folder, `${name}.ts`)
  writeFileSync(ts, body)
  const sh = join(folder, name)
  writeFileSync(sh, `#!/bin/sh\nexec bun ${ts} "$@"\n`)
  chmodSync(sh, 0o755)
  return sh
}

describe('database tunnel', () => {
  test('reads the tunnel with or without the line breaks the password field strips', () => {
    const t = readSshTunnel(VALUE)
    expect(t).toMatchObject({
      usuario: 'ec2-user',
      host: 'bastion.exemplo.com',
      porta: 2222,
      hostKey: HOST_KEY,
    })
    expect(t.chave).toStartWith(`-----BEGIN ${MARK}-----\n`)
    expect(readSshTunnel(VALUE.replace(/\n/g, ''))).toEqual(t)
    expect(readSshTunnel(`ssh://u@bastionhostkey: ${HOST_KEY} ${KEY}`).host).toBe('bastion')
    expect(readSshTunnel(`ssh://u@b\nhostkey: ${HOST_KEY}\n${KEY}`).porta).toBe(22)
  })

  test('without a host key, without a key or with a strange destination, refuses without showing the key', () => {
    expect(() => readSshTunnel(`ssh://u@b:22\n${KEY}`)).toThrow('hostkey')
    expect(() => readSshTunnel(`ssh://u@b:22\nhostkey: ${HOST_KEY}`)).toThrow('private key')
    expect(() => readSshTunnel(`http://u@b\nhostkey: ${HOST_KEY}\n${KEY}`)).toThrow('ssh://')
    expect(() => readSshTunnel(`ssh://-oProxyCommand=x@b\nhostkey: ${HOST_KEY}\n${KEY}`)).toThrow()
    expect(() => readSshTunnel(`ssh://-oProxyCommand@b\nhostkey: ${HOST_KEY}\n${KEY}`)).toThrow()
    expect(() => readSshTunnel(`ssh://u@-oProxyCommand\nhostkey: ${HOST_KEY}\n${KEY}`)).toThrow()
    try {
      readSshTunnel(`ssh://u@b:22\n${KEY}`)
    } catch (e) {
      expect((e as Error).message).not.toContain(BODY.slice(0, 20))
    }
  })

  test('the address says which item is the tunnel', () => {
    expect(addressWithTunnel('postgres://r:s@db.interno:5432/app?ssh=BASTION&sslmode=require')).toEqual({
      endereco: 'postgres://r:s@db.interno:5432/app?sslmode=require',
      item: 'BASTION',
    })
    expect(addressWithTunnel('postgres://r:s@db:5432/app').item).toBeNull()
  })

  test('ssh checks the bastion key and only forwards one port', () => {
    const t = readSshTunnel(VALUE)
    const args = sshArguments(t, { chave: '/tmp/k', conhecidos: '/tmp/c' }, 40000, {
      host: 'db',
      porta: 5432,
    })
    expect(args).toContain('StrictHostKeyChecking=yes')
    expect(args).toContain('BatchMode=yes')
    expect(args.slice(-3)).toEqual(['-L', '127.0.0.1:40000:db:5432', 'ec2-user@bastion.exemplo.com'])
    expect(knownHostLine(t)).toBe(`[bastion.exemplo.com]:2222 ${HOST_KEY}\n`)
  })

  test('opens the tunnel only during the query and deletes the key afterwards', async () => {
    const record = join(folder, 'args.json')
    const ssh = fakeSsh(
      'ssh-ok',
      `const args = process.argv.slice(2)
const l = args[args.indexOf('-L') + 1].split(':')
const chave = args[args.indexOf('-i') + 1]
await Bun.write(${JSON.stringify(record)}, JSON.stringify({ args, chave, temChave: await Bun.file(chave).exists() }))
Bun.listen({ hostname: '127.0.0.1', port: Number(l[1]), socket: { data() {} } })
await new Promise(() => {})`,
    )
    let used = ''
    const r = await withTunnelIfNeeded(
      'postgres://leitura:s@db.interno:6543/app?ssh=BASTION',
      async (name) => {
        expect(name).toBe('BASTION')
        return VALUE
      },
      async (address) => {
        used = address
        return 'linhas'
      },
      { ssh },
    )
    expect(r).toBe('linhas')
    expect(used).toMatch(/^postgres:\/\/leitura:s@127\.0\.0\.1:\d+\/app$/)
    const seen = JSON.parse(readFileSync(record, 'utf8'))
    expect(seen.temChave).toBe(true)
    expect(seen.args).toContain(`127.0.0.1:${new URL(used).port}:db.interno:6543`)
    expect(existsSync(seen.chave)).toBe(false)
  })

  test('a tunnel that does not open returns the ssh reason and does not run the query', async () => {
    const ssh = fakeSsh('ssh-falha', `console.error('Host key verification failed.')\nprocess.exit(255)`)
    let ran = false
    await expect(
      withTunnelIfNeeded(
        'postgres://r:s@db:5432/app?ssh=BASTION',
        async () => VALUE,
        async () => {
          ran = true
        },
        { ssh },
      ),
    ).rejects.toThrow('the SSH tunnel did not open: Host key verification failed.')
    expect(ran).toBe(false)
  })
})
