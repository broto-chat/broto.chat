import { afterAll, describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import {
  argumentosDoSsh,
  comTunelSePreciso,
  enderecoComTunel,
  leTunelSsh,
  linhaDeHostConhecido,
} from './tunelDoBanco'

const pasta = pastaTemporaria('broto-tunel-teste-')
afterAll(() => rmSync(pasta, { recursive: true, force: true }))

const HOST_KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOrrTf7lUoZ1b9iVfJzqk3S5c2fQ6c9P1qNq7m0tKZx1'
const CORPO = 'b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAtzc2gtZWQyNTUxOQ'.repeat(3)
const MARCA = ['OPENSSH', 'PRIVATE', 'KEY'].join(' ')
const CHAVE = `-----BEGIN ${MARCA}-----\n${CORPO.match(/.{1,70}/g)?.join('\n')}\n-----END ${MARCA}-----`
const VALOR = `ssh://ec2-user@bastion.exemplo.com:2222\nhostkey: ${HOST_KEY}\n${CHAVE}\n`

function sshFalso(nome: string, corpo: string) {
  const ts = join(pasta, `${nome}.ts`)
  writeFileSync(ts, corpo)
  const sh = join(pasta, nome)
  writeFileSync(sh, `#!/bin/sh\nexec bun ${ts} "$@"\n`)
  chmodSync(sh, 0o755)
  return sh
}

describe('database tunnel', () => {
  test('reads the tunnel with or without the line breaks the password field strips', () => {
    const t = leTunelSsh(VALOR)
    expect(t).toMatchObject({
      usuario: 'ec2-user',
      host: 'bastion.exemplo.com',
      porta: 2222,
      hostKey: HOST_KEY,
    })
    expect(t.chave).toStartWith(`-----BEGIN ${MARCA}-----\n`)
    expect(leTunelSsh(VALOR.replace(/\n/g, ''))).toEqual(t)
    expect(leTunelSsh(`ssh://u@bastionhostkey: ${HOST_KEY} ${CHAVE}`).host).toBe('bastion')
    expect(leTunelSsh(`ssh://u@b\nhostkey: ${HOST_KEY}\n${CHAVE}`).porta).toBe(22)
  })

  test('without a host key, without a key or with a strange destination, refuses without showing the key', () => {
    expect(() => leTunelSsh(`ssh://u@b:22\n${CHAVE}`)).toThrow('hostkey')
    expect(() => leTunelSsh(`ssh://u@b:22\nhostkey: ${HOST_KEY}`)).toThrow('private key')
    expect(() => leTunelSsh(`http://u@b\nhostkey: ${HOST_KEY}\n${CHAVE}`)).toThrow('ssh://')
    expect(() => leTunelSsh(`ssh://-oProxyCommand=x@b\nhostkey: ${HOST_KEY}\n${CHAVE}`)).toThrow()
    expect(() => leTunelSsh(`ssh://-oProxyCommand@b\nhostkey: ${HOST_KEY}\n${CHAVE}`)).toThrow()
    expect(() => leTunelSsh(`ssh://u@-oProxyCommand\nhostkey: ${HOST_KEY}\n${CHAVE}`)).toThrow()
    try {
      leTunelSsh(`ssh://u@b:22\n${CHAVE}`)
    } catch (e) {
      expect((e as Error).message).not.toContain(CORPO.slice(0, 20))
    }
  })

  test('the address says which item is the tunnel', () => {
    expect(enderecoComTunel('postgres://r:s@db.interno:5432/app?ssh=BASTION&sslmode=require')).toEqual({
      endereco: 'postgres://r:s@db.interno:5432/app?sslmode=require',
      item: 'BASTION',
    })
    expect(enderecoComTunel('postgres://r:s@db:5432/app').item).toBeNull()
  })

  test('ssh checks the bastion key and only forwards one port', () => {
    const t = leTunelSsh(VALOR)
    const args = argumentosDoSsh(t, { chave: '/tmp/k', conhecidos: '/tmp/c' }, 40000, {
      host: 'db',
      porta: 5432,
    })
    expect(args).toContain('StrictHostKeyChecking=yes')
    expect(args).toContain('BatchMode=yes')
    expect(args.slice(-3)).toEqual(['-L', '127.0.0.1:40000:db:5432', 'ec2-user@bastion.exemplo.com'])
    expect(linhaDeHostConhecido(t)).toBe(`[bastion.exemplo.com]:2222 ${HOST_KEY}\n`)
  })

  test('opens the tunnel only during the query and deletes the key afterwards', async () => {
    const registro = join(pasta, 'args.json')
    const ssh = sshFalso(
      'ssh-ok',
      `const args = process.argv.slice(2)
const l = args[args.indexOf('-L') + 1].split(':')
const chave = args[args.indexOf('-i') + 1]
await Bun.write(${JSON.stringify(registro)}, JSON.stringify({ args, chave, temChave: await Bun.file(chave).exists() }))
Bun.listen({ hostname: '127.0.0.1', port: Number(l[1]), socket: { data() {} } })
await new Promise(() => {})`,
    )
    let usado = ''
    const r = await comTunelSePreciso(
      'postgres://leitura:s@db.interno:6543/app?ssh=BASTION',
      async (nome) => {
        expect(nome).toBe('BASTION')
        return VALOR
      },
      async (endereco) => {
        usado = endereco
        return 'linhas'
      },
      { ssh },
    )
    expect(r).toBe('linhas')
    expect(usado).toMatch(/^postgres:\/\/leitura:s@127\.0\.0\.1:\d+\/app$/)
    const visto = JSON.parse(readFileSync(registro, 'utf8'))
    expect(visto.temChave).toBe(true)
    expect(visto.args).toContain(`127.0.0.1:${new URL(usado).port}:db.interno:6543`)
    expect(existsSync(visto.chave)).toBe(false)
  })

  test('a tunnel that does not open returns the ssh reason and does not run the query', async () => {
    const ssh = sshFalso('ssh-falha', `console.error('Host key verification failed.')\nprocess.exit(255)`)
    let rodou = false
    await expect(
      comTunelSePreciso(
        'postgres://r:s@db:5432/app?ssh=BASTION',
        async () => VALOR,
        async () => {
          rodou = true
        },
        { ssh },
      ),
    ).rejects.toThrow('the SSH tunnel did not open: Host key verification failed.')
    expect(rodou).toBe(false)
  })
})
