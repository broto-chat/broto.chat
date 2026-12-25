import { beforeAll, describe, expect, test } from 'bun:test'
import { chmodSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { runWithLimits } from '@broto/types/command'
import { ProcessManager } from '@broto/types/processes'
import { temporaryFolder } from '@broto/types/temporary'
import type { FileOrder } from './files'
import { Guard, guardFor } from './guard'
import type { PortraitResult } from './portraits'

const secret = 'fake-secret-only-for-this-test'

describe('without the guard path or outside macOS', () => {
  test('nothing changes', () => {
    expect(guardFor({}, '/tmp/x', 'darwin')).toBeNull()
    expect(guardFor({ BROTO_GUARD: '/tmp/x' }, '/tmp/x', 'linux')).toBeNull()
  })
})

describe.skipIf(process.platform !== 'darwin')('agent commands on this computer', () => {
  let base = ''
  let data = ''
  let raiz = ''
  let home = ''
  let app = ''
  let folder = ''
  let guard: Guard

  beforeAll(() => {
    base = realpathSync(temporaryFolder('broto-guard-'))
    data = join(base, 'support', 'data')
    raiz = join(data, 'computador')
    home = join(base, 'home')
    app = join(base, 'app')
    folder = join(raiz, 'agentes', 'a')
    for (const dir of [folder, home, app, join(raiz, 'retratos')]) mkdirSync(dir, { recursive: true })
    writeFileSync(join(data, 'secret'), secret)
    guard = new Guard({ raiz, private: data })
  })

  const run = async (command: string) => {
    const r = await runWithLimits(
      guard.wrap(['bash', '-c', command]),
      { cwd: folder, env: { PATH: '/usr/bin:/bin' } },
      { segundos: 20, maxSaidaKb: 64 },
    )
    return r
  }

  test('cannot read the secret, directly, through a link or from a child process', async () => {
    symlinkSync(join(data, 'secret'), join(folder, 'link'))
    for (const command of [
      `cat ${join(data, 'secret')}`,
      'cat link',
      'cat ../../../secret',
      `sh -c 'cat ${join(data, 'secret')}'`,
      `cp ${join(data, 'secret')} copy && cat copy`,
      `ln ${join(data, 'secret')} hard && cat hard`,
      `mv ${join(base, 'support')} ${join(base, 'moved')} && cat ${join(base, 'moved', 'data', 'secret')}`,
    ]) {
      const r = await run(command)
      expect(r.codigo).not.toBe(0)
      expect(r.saida).not.toContain(secret)
    }
  })

  test('reads nothing personal in the home folder, only where programs live', async () => {
    const mine = join(base, 'person')
    const files = {
      kept: ['.ssh/sample', '.config/tool/sample', '.cargo/credentials.toml', 'Documents/sample', '.sample'],
      used: ['.tool/bin/hello', '.tool/lib/data', 'Library/tools/hello-too'],
    }
    for (const file of [...files.kept, ...files.used]) {
      mkdirSync(dirname(join(mine, file)), { recursive: true })
      writeFileSync(join(mine, file), secret)
    }
    writeFileSync(join(mine, '.tool/bin/hello'), '#!/bin/sh\ncat "$(dirname "$0")/../lib/data"\n')
    chmodSync(join(mine, '.tool/bin/hello'), 0o755)
    mkdirSync(join(mine, '.cargo', 'bin'), { recursive: true })
    const path = [join(mine, '.tool/bin'), join(mine, '.cargo/bin'), join(mine, 'Library/tools'), mine]
    const own = new Guard({ raiz, private: data, home: mine, path: path.join(':') })
    const read = (command: string) =>
      runWithLimits(
        own.wrap(['bash', '-c', command]),
        { cwd: folder, env: { PATH: `${path[0]}:/usr/bin:/bin` } },
        { segundos: 20, maxSaidaKb: 64 },
      )
    for (const file of files.kept) {
      const r = await read(`cat '${join(mine, file)}'`)
      expect([file, r.codigo]).not.toEqual([file, 0])
      expect(r.saida).not.toContain(secret)
    }
    expect((await read('hello')).saida).toContain(secret)
    expect((await read(`cat '${join(mine, 'Library/tools/hello-too')}'`)).codigo).toBe(0)
  })

  test('a bin in a dot folder does not open the settings of that tool', async () => {
    const mine = join(base, 'dotted')
    const files = {
      kept: ['.tool/config.json', '.tool/share/sample', '.local/share/uv/credentials/sample'],
      used: ['.tool/libexec/data', '.tool/versions/data', '.tool/pyvenv.cfg', '.local/share/uv/python/data'],
    }
    for (const file of [...files.kept, ...files.used]) {
      mkdirSync(dirname(join(mine, file)), { recursive: true })
      writeFileSync(join(mine, file), secret)
    }
    mkdirSync(join(mine, '.tool', 'bin'), { recursive: true })
    const own = new Guard({ raiz, private: data, home: mine, path: join(mine, '.tool', 'bin') })
    const read = (file: string) =>
      runWithLimits(
        own.wrap(['cat', join(mine, file)]),
        { cwd: folder, env: { PATH: '/usr/bin:/bin' } },
        { segundos: 20, maxSaidaKb: 64 },
      )
    for (const file of files.kept) expect([file, (await read(file)).saida]).not.toEqual([file, secret])
    for (const file of files.used) expect([file, (await read(file)).codigo]).toEqual([file, 0])
  })

  test('writes only inside the agents and shared folders', async () => {
    const outside = Bun.spawn(['sleep', '30'])
    try {
      for (const command of [
        `echo x > ${join(data, 'secret')}`,
        `echo x > ${join(raiz, 'retratos', 'config')}`,
        `echo x > ${join(raiz, 'estado', 'baixados', 'x')}`,
        `echo x > ${join(app, 'main.js')}`,
        `echo x > ${join(home, '.zshrc')}`,
        `echo x > ${join(base, 'anywhere')}`,
        `echo x > /private/tmp/broto-guard-outside-${process.pid}`,
        `mv ${folder} ${folder}-moved`,
        `ln -s ${data} ${join(raiz, 'agentes', 'planted')}`,
        `mv ${join(raiz, 'compartilhada')} ${join(raiz, 'agentes', 'a', 'c')}`,
        `kill ${outside.pid}`,
      ])
        expect([command, (await run(command)).codigo]).not.toEqual([command, 0])
      expect(outside.killed).toBe(false)
      expect(readFileSync(join(data, 'secret'), 'utf8')).toBe(secret)
    } finally {
      outside.kill()
    }
  })

  test('cannot change the preferences of this Mac', async () => {
    const domain = `chat.broto.guard-test-${process.pid}`
    try {
      const r = await run(`/usr/bin/defaults write ${domain} key value`)
      expect(r.codigo).not.toBe(0)
      expect(Bun.spawnSync(['/usr/bin/defaults', 'read', domain, 'key']).exitCode).not.toBe(0)
    } finally {
      Bun.spawnSync(['/usr/bin/defaults', 'delete', domain])
    }
  })

  test('does not get preferences through the preferences service', async () => {
    const domain = `chat.broto.guard-read-${process.pid}`
    try {
      expect(Bun.spawnSync(['/usr/bin/defaults', 'write', domain, 'key', secret]).exitCode).toBe(0)
      const own = new Guard({ raiz, private: data })
      const r = await runWithLimits(
        own.wrap(['/usr/bin/defaults', 'read', domain, 'key']),
        { cwd: folder, env: { PATH: '/usr/bin:/bin' } },
        { segundos: 20, maxSaidaKb: 64 },
      )
      expect(r.saida).not.toContain(secret)
    } finally {
      Bun.spawnSync(['/usr/bin/defaults', 'delete', domain])
    }
  })

  test('local sockets are reachable only inside the work folders', async () => {
    const outer = temporaryFolder('broto-s-')
    const near = new Guard({ raiz: join(outer, 'r'), private: data })
    const inside = join(outer, 'r', 'compartilhada')
    const listen =
      "require('node:net').createServer((c) => c.end('hello')).listen('s', () => console.log('up'))"
    const servers = [inside, outer].map((cwd) =>
      Bun.spawn([process.execPath, '-e', listen], { cwd, stdout: 'pipe' }),
    )
    const connect = (cwd: string) =>
      runWithLimits(near.wrap(['/usr/bin/nc', '-U', 's']), { cwd, env: {} }, { segundos: 10, maxSaidaKb: 16 })
    try {
      await Promise.all(servers.map((server) => server.stdout.getReader().read()))
      expect((await connect(outer)).saida).not.toContain('hello')
      expect((await connect(inside)).saida).toContain('hello')
    } finally {
      for (const server of servers) server.kill()
    }
  }, 30_000)

  const finished = async (processes: ProcessManager, id: string) => {
    let seen = processes.sees('a', folder, id)
    for (let i = 0; i < 100 && seen.estado === 'rodando'; i++) {
      await Bun.sleep(100)
      seen = processes.sees('a', folder, id)
    }
    return seen
  }

  const manager = () => new ProcessManager({ wrap: guard.wrap, records: () => guard.state('processos', 'a') })

  test('background processes are refused too and their records are out of reach', async () => {
    const processes = manager()
    const p = processes.start({ agente: 'a', pasta: folder, comando: `cat ${join(data, 'secret')}` })
    const seen = await finished(processes, p.id)
    expect(seen.codigo).not.toBe(0)
    expect(seen.saida).not.toContain(secret)
    const log = join(guard.state('processos', 'a'), `${p.id}.log`)
    expect((await run(`ln -sf ${join(data, 'secret')} '${log}'`)).codigo).not.toBe(0)
    const echo = processes.start({ agente: 'a', pasta: folder, comando: 'echo to-stderr >/dev/stderr' })
    expect((await finished(processes, echo.id)).saida).toContain('to-stderr')
  })

  const tool = (order: FileOrder) => guard.run<unknown>({ kind: 'file', folder, order })

  test('file tools run isolated, also through links', async () => {
    symlinkSync(data, join(folder, 'dir'))
    for (const order of [
      { acao: 'ler', caminho: 'link' },
      { acao: 'ler', caminho: 'dir/secret' },
      { acao: 'escrever', caminho: 'link', base64: 'eA==' },
      { acao: 'escrever', caminho: 'dir/secret', base64: 'eA==' },
      { acao: 'listar', caminho: 'dir' },
    ] as FileOrder[])
      await expect(tool(order)).rejects.toThrow()
    const found = await tool({ acao: 'buscar', caminho: 'dir', padrao: secret }).catch(() => null)
    expect(JSON.stringify(found)).not.toContain(`"texto"`)
    const names = await tool({ acao: 'achar', caminho: 'dir', padrao: '**/*' }).catch(() => null)
    expect(JSON.stringify(names)).not.toContain('secret')
    expect(readFileSync(join(data, 'secret'), 'utf8')).toBe(secret)
    await tool({ acao: 'escrever', caminho: 'n/f', base64: 'b2s=' })
    expect(await tool({ acao: 'ler', caminho: 'n/f' })).toEqual({ base64: 'b2s=', tamanho: 2 })
  }, 120_000)

  test('snapshots are taken and rolled back inside the sandbox', async () => {
    const work = join(raiz, 'agentes', 'p')
    mkdirSync(work, { recursive: true })
    writeFileSync(join(work, 'f'), 'one')
    const base = { kind: 'portraits', root: raiz, agent: 'p', folder: work } as const
    const writes = { writes: [guard.portraitsFolder()] }
    const taken = await guard.run<PortraitResult>({ ...base, action: 'take' }, writes)
    if (!taken.ok) throw new Error(taken.motivo)
    writeFileSync(join(work, 'f'), 'two')
    await guard.run({ ...base, action: 'rollback', id: taken.id, inRun: false }, writes)
    expect(readFileSync(join(work, 'f'), 'utf8')).toBe('one')
  }, 120_000)

  test('refuses a replaced agent folder and local addresses', () => {
    symlinkSync(data, join(raiz, 'agentes', 'b'))
    expect(() => guard.agentFolder(join(raiz, 'agentes', 'b'))).toThrow()
    expect(() => guard.agentFolder(folder)).not.toThrow()
    for (const url of [`file://${data}/secret`, join(data, 'secret'), '--no-sandbox', 'view-source:file:///'])
      expect(() => guard.address(url)).toThrow()
    expect(() => guard.address('https://example.com')).not.toThrow()
  })

  test('without the sandbox the command does not run', () => {
    const none = new Guard({ raiz, private: data, sandbox: join(base, 'missing') })
    expect(() => none.wrap(['true'])).toThrow()
  })
})
