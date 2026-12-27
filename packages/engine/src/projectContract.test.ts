import { describe, expect, setDefaultTimeout, test } from 'bun:test'
import { chmodSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { prAuthors } from './prAuthorship'
import {
  CheckRecord,
  checks,
  checkText,
  commandFolder,
  openPrAppByThe,
  openPrGhByThe,
  remoteRepository,
  verifyProject,
} from './projectContract'
import { tool } from './tools'
import { mergeNumber, prGateBefore } from './tools/commands'

// git de verdade: sob carga da máquina cada teste passa de 5 s
setDefaultTimeout(30_000)

const folder = realpathSync(temporaryFolder('broto-contrato-'))
process.on('exit', () => rmSync(folder, { recursive: true, force: true }))
const env = { PATH: process.env.PATH ?? '', HOME: folder, GIT_CONFIG_NOSYSTEM: '1' }

const sh = (c: string, cwd = folder) => {
  const p = Bun.spawnSync(['sh', '-c', c], { cwd, env, stdout: 'pipe', stderr: 'pipe' })
  return { codigo: p.exitCode ?? 1, saida: `${p.stdout}${p.stderr}`, estouro: null }
}
const execute = async (c: string) => sh(c)

function repo(name: string, contract: object | null, files: Record<string, string> = {}) {
  const dir = join(folder, name)
  mkdirSync(dir, { recursive: true })
  for (const [k, v] of Object.entries(files)) {
    mkdirSync(join(dir, k, '..'), { recursive: true })
    writeFileSync(join(dir, k), v)
  }
  if (contract) writeFileSync(join(dir, 'broto.json'), JSON.stringify(contract))
  sh(
    'git init -q -b main && git config user.email a@b.c && git config user.name a && git remote add origin git@github.com:Time/App.git && git add -A && git commit -qm x',
    dir,
  )
  return dir
}

const contract = (gate: string) => ({
  version: 1,
  gates: [{ name: 'testes', command: gate, seconds: 20 }],
  rules: [
    {
      id: 'sem-cor',
      pattern: '#[0-9a-f]{6}',
      files: ['src/*'],
      message: 'Use token.',
      examples: { matches: ['#a1b2c3'], nonMatches: ['var(--cor)'] },
    },
  ],
})

describe('reading the command and the remote', () => {
  test('finds the cd folder and the gh pr', () => {
    expect(commandFolder('cd app && gh pr create --fill')).toBe('app')
    expect(commandFolder("cd 'meu app'; gh pr create")).toBe('meu app')
    expect(commandFolder('gh pr create')).toBe('.')
    expect(openPrGhByThe('cd x && gh pr create --draft')).toBe(true)
    expect(openPrGhByThe('gh pr merge 3 --squash')).toBe(true)
    expect(openPrGhByThe('gh pr view 3')).toBe(false)
    expect(openPrAppByThe('github__create_pull_request')).toBe(true)
    expect(openPrAppByThe('github__list_pull_requests')).toBe(false)
  })

  test('owner and repository of the remote', () => {
    expect(remoteRepository('git@github.com:Time/App.git')).toBe('time/app')
    expect(remoteRepository('https://github.com/time/app')).toBe('time/app')
    expect(remoteRepository('https://gitlab.com/time/app')).toBeNull()
  })
})

describe('verifyProject', () => {
  test("environment: the requested Node goes in the gates' PATH and the agent reads how to use it", async () => {
    const only = process.platform === 'darwin' ? 'darwin' : 'linux'
    const file = process.arch === 'arm64' ? 'arm64' : 'x64'
    const bin = join(folder, '.cache', 'broto', 'node', `node-v999.1.0-${only}-${file}`, 'bin')
    mkdirSync(bin, { recursive: true })
    writeFileSync(join(bin, 'node'), '#!/bin/sh\necho v999.1.0\n')
    chmodSync(join(bin, 'node'), 0o755)
    const dir = repo('ambiente', {
      ...contract('node --version | grep -q v999.1.0'),
      environment: { node: '999' },
    })
    const v = await verifyProject(execute, dir, true)
    expect(v.portoes).toEqual([{ nome: 'testes', ok: true, saida: '' }])
    expect(v.ambiente).toEqual([bin])
    expect(checkText(v, 1)).toContain(`export PATH='${bin}':"$PATH"`)
  })

  test('environment that does not prepare comes before the gates', async () => {
    const dir = repo('ambiente-quebrado', {
      ...contract('touch rodou'),
      environment: { prepare: [{ name: 'jq', check: 'false', install: 'echo sem rede; exit 1' }] },
    })
    const v = await verifyProject(execute, dir, true)
    expect(v.ok).toBe(false)
    expect(v.portoes.map((p) => [p.nome, p.ok])).toEqual([['environment', false]])
    expect(checkText(v, 1)).toContain('the install of jq failed')
    expect(sh('test -f rodou', dir).codigo).toBe(1)
  })

  test('without broto.json: passes, no contract', async () => {
    const dir = repo('sem', null, { 'a.txt': 'x' })
    const v = await verifyProject(execute, dir, true)
    expect(v.contrato).toBeNull()
    expect(v.ok).toBe(true)
    expect(checkText(v, 1)).toContain('has no broto.json')
  })

  test('a broken rule and a failing gate come back with what to fix', async () => {
    const dir = repo('quebra', contract('echo falhou && exit 1'), { 'src/a.ts': "const c = '#abcdef'\n" })
    const v = await verifyProject(execute, dir, true)
    expect(v.ok).toBe(false)
    expect(v.repositorio).toBe('time/app')
    expect(v.piorou).toEqual([{ regra: 'sem-cor', arquivo: 'src/a.ts', antes: 0, agora: 1 }])
    const t = checkText(v, 1)
    expect(t).toContain('Rule sem-cor: Use token.')
    expect(t).toContain('Gate testes failed')
    expect(t).toContain('failed')
    expect(checkText(v, 3)).toContain('Stop here')
  })

  test('an old case in the ratchet passes; a new file outside the ratchet does not', async () => {
    const dir = repo('catraca', contract('true'), {
      'src/a.ts': "'#abcdef'\n",
      'broto.ratchet.json': JSON.stringify({ 'sem-cor': { 'src/a.ts': 1 } }),
    })
    expect((await verifyProject(execute, dir, true)).ok).toBe(true)
    writeFileSync(join(dir, 'src/b.ts'), "'#123456'\n")
    const v = await verifyProject(execute, dir, false)
    expect(v.ok).toBe(false)
    expect(v.portoes).toEqual([])
  })

  test('a project with the old Portuguese keys, rule id and ratchet file name still passes and still blocks', async () => {
    const legacy = {
      versao: 1,
      portoes: [{ nome: 'testes', comando: 'true', segundos: 20 }],
      regras: [
        {
          id: 'cor-so-por-token',
          padrao: '#[0-9a-f]{6}',
          arquivos: ['src/*'],
          mensagem: 'Use token.',
          exemplos: { casa: ['#a1b2c3'], naoCasa: ['var(--cor)'] },
        },
      ],
      ambiente: { node: '999' },
    }
    const dir = repo(
      'legado',
      { ...legacy, ambiente: undefined },
      {
        'src/a.ts': "'#abcdef'\n",
        'broto.catraca.json': JSON.stringify({ 'cor-so-por-token': { 'src/a.ts': 1 } }),
      },
    )
    const ok = await verifyProject(execute, dir, true)
    expect(ok.ok).toBe(true)
    expect(ok.ratchetFile).toBe('broto.catraca.json')
    expect(ok.contrato?.rules.map((r) => r.id)).toEqual(['color-only-by-token'])
    writeFileSync(join(dir, 'src/b.ts'), "'#123456'\n")
    const v = await verifyProject(execute, dir, false)
    expect(v.ok).toBe(false)
    expect(v.piorou.map((m) => `${m.regra} ${m.arquivo}`)).toEqual(['color-only-by-token src/b.ts'])
  })

  test('the new ratchet file name wins over the old one when both exist', async () => {
    const dir = repo('os-dois', contract('true'), {
      'src/a.ts': "'#abcdef'\n",
      'broto.catraca.json': JSON.stringify({}),
      'broto.ratchet.json': JSON.stringify({ 'sem-cor': { 'src/a.ts': 1 } }),
    })
    const v = await verifyProject(execute, dir, false)
    expect(v.ok).toBe(true)
    expect(v.ratchetFile).toBe('broto.ratchet.json')
  })

  test('a rule without examples passes with a warning until the deadline and fails after; an example that misbehaves blocks', async () => {
    const withoutExamples = {
      ...contract('true'),
      rules: [{ id: 'sem-cor', pattern: '#[0-9a-f]{6}', files: ['src/*'], message: 'Use token.' }],
    }
    const withoutExample = repo('sem-exemplo', withoutExamples, { 'src/a.ts': 'ok\n' })
    const before = Date.parse('2027-03-31T23:00:00-03:00')
    const v1 = await verifyProject(execute, withoutExample, false, before)
    expect(v1.ok).toBe(true)
    expect(v1.semExemplos).toEqual(['sem-cor'])
    expect(checkText(v1, 1)).toContain('Rule(s) without examples: sem-cor')
    expect(checkText(v1, 1)).toContain('Until 31/03/2027 it is a warning')
    const after = await verifyProject(execute, withoutExample, false, Date.parse('2027-04-01T00:00:00-03:00'))
    expect(after.ok).toBe(false)
    expect(after.errosDoContrato[0]).toContain('missing the examples')

    const withExample = (match: string[]) => ({
      ...contract('true'),
      rules: [
        {
          id: 'sem-espaco',
          pattern: 'a[[:space:]]b',
          files: ['src/*'],
          message: 'Junte.',
          examples: { matches: match, nonMatches: ['a:b'] },
        },
      ],
    })
    const good = await verifyProject(
      execute,
      repo('exemplo-bom', withExample(['a b']), { 'src/a.ts': 'ok\n' }),
      false,
    )
    expect(good.ok).toBe(true)
    expect(good.semExemplos).toEqual([])
    const bad = await verifyProject(
      execute,
      repo('exemplo-ruim', withExample(['ab']), { 'src/a.ts': 'ok\n' }),
      false,
    )
    expect(bad.ok).toBe(false)
    expect(bad.falhasDosExemplos).toEqual(['rule sem-espaco: the example "ab" should be caught and is not'])
    expect(checkText(bad, 1)).toContain('do not prove what they say')
  })

  test('size rule: an old large file does not grow and a new file does not exceed the limit', async () => {
    const dir = repo(
      'tamanho',
      {
        ...contract('true'),
        rules: [
          {
            id: 'large-file',
            type: 'lines',
            limit: 3,
            files: ['src/*'],
            message: 'Quebre o arquivo.',
            examples: { matches: [4], nonMatches: [3] },
          },
        ],
      },
      {
        'src/a.ts': '1\n2\n3\n4\n5\n',
        'broto.ratchet.json': JSON.stringify({ 'large-file': { 'src/a.ts': 5 } }),
      },
    )
    expect((await verifyProject(execute, dir, false)).ok).toBe(true)
    writeFileSync(join(dir, 'src/a.ts'), '1\n2\n3\n4\n5\n6\n')
    writeFileSync(join(dir, 'src/b.ts'), '1\n2\n3\n4\n')
    const v = await verifyProject(execute, dir, false)
    expect(v.ok).toBe(false)
    expect(v.piorou).toEqual([
      { regra: 'large-file', arquivo: 'src/a.ts', antes: 5, agora: 6 },
      { regra: 'large-file', arquivo: 'src/b.ts', antes: 0, agora: 4 },
    ])
    expect(v.relatorioRegras).toContain('4 lines (limit 3)')
  })

  test('an invalid contract does not pass', async () => {
    const dir = repo('invalido', { version: 2 })
    const v = await verifyProject(execute, dir, true)
    expect(v.ok).toBe(false)
    expect(checkText(v, 1)).toContain('broto.json')
  })
})

describe('verification record', () => {
  test('counts the attempts that failed and resets when it passes', () => {
    let t = 0
    const r = new CheckRecord(() => t)
    const v = {
      raiz: '/r',
      sha: 'a',
      ramo: 'feat/x',
      repositorio: 'time/app',
      contrato: { version: 1 as const, gates: [], rules: [] },
      errosDoContrato: [],
      piorou: [],
      melhorou: [],
      relatorioRegras: '',
      falhasDosExemplos: [],
      semExemplos: [],
      portoes: [],
      ok: false,
    }
    expect(r.note('ag', 'e1', v)).toBe(1)
    expect(r.note('ag', 'e1', v)).toBe(2)
    expect(r.passedInCommit('ag', '/r', 'a')).toBe(false)
    expect(r.note('ag', 'e1', { ...v, ok: true })).toBe(0)
    expect(r.passedInCommit('ag', '/r', 'a')).toBe(true)
    expect(r.passedInBranch('ag', 'Time/App', 'feat/x')).toBe(true)
    expect(r.hasContract('time/app')).toBe(true)
    t = 7 * 3_600_000
    expect(r.passedInCommit('ag', '/r', 'a')).toBe(false)
  })
})

describe('author check by patch-id', () => {
  test('passes on the same content and not on another', () => {
    const r = new CheckRecord(() => 0)
    r.note('ag', 'e1', {
      raiz: '/r',
      sha: 'a',
      ramo: 'feat/y',
      repositorio: 'time/app',
      contrato: null,
      errosDoContrato: [],
      piorou: [],
      melhorou: [],
      relatorioRegras: '',
      falhasDosExemplos: [],
      semExemplos: [],
      portoes: [],
      ok: true,
      patchId: 'p1',
    })
    expect(r.passedInPatch('ag', 'Time/App', 'p1')).toBe(true)
    expect(r.passedInPatch('ag', 'time/app', 'p2')).toBe(false)
  })
})

describe('the PR only goes out with the contract passing', () => {
  const db = new Db()
  const p = db.createPerson('a@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const agent = db.createAgent(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    responsavelId: p.id,
  })
  const ctx = {
    db,
    agente: agent,
    execucao: { id: 'x-pr' } as never,
    pasta: folder,
    avisa: () => {},
    partes: [],
    enfileira: () => {},
    comandos: { segundos: 30, maxSaidaKb: 64 },
  }

  test('gh pr create in a repository with a broken rule does not run gh', async () => {
    repo('pr', contract('true'), { 'src/a.ts': "'#abcdef'\n" })
    const r = String(
      await (tool('run_command') as NonNullable<ReturnType<typeof tool>>).executa(ctx, {
        comando: 'cd pr && gh pr create --fill',
      }),
    )
    expect(r).toContain('The PR was not opened')
    expect(r).toContain('Rule sem-cor')
  })

  test('with the contract passing on the commit, the gate releases', async () => {
    const dir = repo('pr-ok', contract('true'), { 'src/a.ts': 'ok\n' })
    expect(await prGateBefore(ctx, 'run_command', { comando: 'cd pr-ok && gh pr create --fill' })).toBeNull()
    const sha = sh('git rev-parse HEAD', dir).saida.trim()
    expect(checks.passedInCommit(agent.id, dir, sha)).toBe(true)
  })

  test('through the app: a repository with a contract and a branch without verification is blocked', async () => {
    const b = await prGateBefore(ctx, 'github__create_pull_request', {
      owner: 'time',
      repo: 'app',
      head: 'outro',
    })
    expect(b).toContain('has not passed it yet')
    expect(prAuthors(db, 'time/app', ['outro'], null).has(agent.id)).toBe(true)
    expect(
      await prGateBefore(ctx, 'github__create_pull_request', { owner: 'x', repo: 'y', head: 'z' }),
    ).toBeNull()
  })

  test('check_project returns the report', async () => {
    const r = String(
      await (tool('check_project') as NonNullable<ReturnType<typeof tool>>).executa(ctx, {
        pasta: 'pr-ok',
      }),
    )
    expect(r).toContain('Contract up to date')
  })
})

describe('a fix becomes a rule', () => {
  const db = new Db()
  const p = db.createPerson('r@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const agent = db.createAgent(w.id, {
    nome: 'Lia',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    responsavelId: p.id,
  })
  const ctx = {
    db,
    agente: agent,
    execucao: { id: 'x-regra' } as never,
    pasta: folder,
    avisa: () => {},
    partes: [],
    enfileira: () => {},
    comandos: { segundos: 30, maxSaidaKb: 64 },
  }
  const add = (a: Record<string, unknown>) =>
    (tool('add_rule') as NonNullable<ReturnType<typeof tool>>).executa(ctx, a)

  test("without a contract, the project gets one; today's cases go into the ratchet and the new one blocks", async () => {
    const dir = repo('regra', null, {
      'src/a.ts': 'antigo(f)\nantigo(g)\n',
      'src/b.ts': 'ok\n',
    })
    const r = String(
      await add({
        pasta: 'regra',
        id: 'sem-antigo',
        padrao: 'antigo\\(',
        arquivos: ['src/*.ts'],
        mensagem: 'Use o novo.',
        exemplos: { casa: ['antigo(x)'], naoCasa: ['novo(x)', 'antigo'] },
      }),
    )
    expect(r).toContain('the project got a broto.json')
    expect(r).toContain('2 case(s) in 1 file(s)')
    expect((await verifyProject(execute, dir, false)).ok).toBe(true)
    writeFileSync(join(dir, 'src/b.ts'), 'antigo(h)\n')
    const v = await verifyProject(execute, dir, false)
    expect(v.ok).toBe(false)
    expect(v.relatorioRegras).toContain('Use o novo.')
  })

  test('the contract is born with the rules of any base, adopting what already exists', async () => {
    const dir = repo('nasce', null, {
      'src/a.ts': 'const x = y as any\n// nota\nconsole.log(x)\n',
      'src/a.test.ts': 'const z = w as any\n',
      'app.py': 'import os  # noqa\n',
    })
    const r = String(
      await add({
        pasta: 'nasce',
        id: 'sem-antigo',
        padrao: 'antigo\\(',
        arquivos: ['src/*.ts'],
        mensagem: 'Use o novo.',
        exemplos: { casa: ['antigo(x)'], naoCasa: ['novo(x)'] },
      }),
    )
    expect(r).toContain('rules for any codebase: no-any, check-disabled, zero-timer')
    const c = JSON.parse(sh('cat broto.json', dir).saida)
    expect(c.rules.map((x: { id: string }) => x.id)).toEqual([
      'no-any',
      'check-disabled',
      'zero-timer',
      'loose-console',
      'todo-without-owner',
      'no-comment',
      'large-file',
      'sem-antigo',
    ])
    const ratchet = JSON.parse(sh('cat broto.ratchet.json', dir).saida)
    expect(ratchet['no-any']).toEqual({ 'src/a.ts': 1 })
    expect(ratchet['check-disabled']).toEqual({ 'app.py': 1 })
    expect(ratchet['no-comment']).toEqual({ 'src/a.ts': 1 })
    expect((await verifyProject(execute, dir, false)).ok).toBe(true)
    writeFileSync(join(dir, 'src/b.ts'), 'export const f = (a: any) => a\n')
    const v = await verifyProject(execute, dir, false)
    expect(v.piorou.map((m) => `${m.regra} ${m.arquivo}`)).toEqual(['no-any src/b.ts'])
  })

  test('a rule without examples or with an example that misbehaves writes nothing', async () => {
    const dir = repo('regra-sem-prova', contract('true'), { 'src/a.ts': 'x\n' })
    const request = (examples?: object) =>
      add({
        pasta: 'regra-sem-prova',
        id: 'sem-x',
        padrao: 'x\\(',
        arquivos: ['src/*'],
        mensagem: 'm',
        exemplos: examples,
      })
    await expect(request()).rejects.toThrow('examples.matches')
    await expect(request({ casa: ['x()', 'y()'], naoCasa: ['x'] })).rejects.toThrow(
      'the example "y()" should be caught and is not',
    )
    expect(sh('git status --porcelain', dir).saida.trim()).toBe('')
  })

  test("lines rule: today's large file goes into the ratchet and does not grow", async () => {
    const large = Array.from({ length: 30 }, (_, i) => `${i}`).join('\n')
    const dir = repo('linhas', contract('true'), { 'src/a.ts': `${large}\n`, 'src/b.ts': 'ok\n' })
    const request = (examples: object, limit: unknown = 20) =>
      add({
        pasta: 'linhas',
        id: 'large-file',
        tipo: 'linhas',
        limite: limit,
        arquivos: ['src/*.ts'],
        mensagem: 'Quebre o arquivo.',
        exemplos: examples,
      })
    await expect(request({ casa: ['10'], naoCasa: ['20'] })).rejects.toThrow(
      'the example "10 lines" should be caught',
    )
    await expect(request({ casa: [21], naoCasa: [20] }, 'muitas')).rejects.toThrow('limit')
    expect(sh('git status --porcelain', dir).saida.trim()).toBe('')
    const r = String(await request({ casa: ['21', 500], naoCasa: [20, 1] }))
    expect(r).toContain('1 file(s) above 20 lines, with 30 lines in the ratchet')
    const c = JSON.parse(sh('cat broto.json', dir).saida)
    expect(c.rules.at(-1)).toEqual({
      id: 'large-file',
      files: ['src/*.ts'],
      message: 'Quebre o arquivo.',
      type: 'lines',
      limit: 20,
      examples: { matches: [21, 500], nonMatches: [20, 1] },
    })
    expect(JSON.parse(sh('cat broto.ratchet.json', dir).saida)['large-file']).toEqual({ 'src/a.ts': 30 })
    expect((await verifyProject(execute, dir, false)).ok).toBe(true)
    writeFileSync(join(dir, 'src/a.ts'), `${large}\n31\n`)
    writeFileSync(join(dir, 'src/c.ts'), `${large}\n`)
    const v = await verifyProject(execute, dir, false)
    expect(v.piorou.map((m) => `${m.arquivo} ${m.antes}->${m.agora}`)).toEqual([
      'src/a.ts 30->31',
      'src/c.ts 0->30',
    ])
  })

  test('a rule added to a project with the old files rewrites them with the English keys, in place', async () => {
    const dir = repo(
      'legado-regra',
      { versao: 1, portoes: [], regras: [] },
      { 'src/a.ts': 'antigo(f)\n', 'broto.catraca.json': JSON.stringify({}) },
    )
    await add({
      pasta: 'legado-regra',
      id: 'sem-antigo',
      padrao: 'antigo\\(',
      arquivos: ['src/*.ts'],
      mensagem: 'Use o novo.',
      exemplos: { casa: ['antigo(x)'], naoCasa: ['novo(x)'] },
    })
    const c = JSON.parse(sh('cat broto.json', dir).saida)
    expect(Object.keys(c).sort()).toEqual(['gates', 'rules', 'version'])
    expect(c.rules[0].files).toEqual(['src/*.ts'])
    expect(JSON.parse(sh('cat broto.catraca.json', dir).saida)['sem-antigo']).toEqual({ 'src/a.ts': 1 })
    expect(sh('test -f broto.ratchet.json', dir).codigo).not.toBe(0)
  })

  test('an invalid rule writes nothing', async () => {
    repo('regra-ruim', contract('true'), { 'src/a.ts': 'x\n' })
    await expect(
      add({ pasta: 'regra-ruim', id: 'Sem Hifen', padrao: 'x', arquivos: ['src/*'], mensagem: 'm' }),
    ).rejects.toThrow('id')
    expect(sh('git status --porcelain', join(folder, 'regra-ruim')).saida.trim()).toBe('')
  })
})

interface RemoteFake {
  dir: string
  contrato: object | null
  titulos: string[]
  arquivos: { filename: string; previous_filename?: string }[]
  base?: string
  headSha?: string
  diff?: string
}

describe('merge on its own only with what GitHub says', () => {
  const db = new Db()
  const p = db.createPerson('j@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const agent = db.createAgent(w.id, {
    nome: 'Caio',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    responsavelId: p.id,
  })
  const t = db.createTask({ workspaceId: w.id, titulo: 'Juntar', agenteId: agent.id })
  const e = db.createRun({ workspaceId: w.id, agenteId: agent.id, tarefaId: t.id, pedido: 'x' })
  const remote = new Map<string, RemoteFake>()
  const json = (v: unknown, status = 200) =>
    new Response(typeof v === 'string' ? v : JSON.stringify(v), { status })
  const fakeGithub = async (url: string, init?: RequestInit) => {
    const { pathname } = new URL(url)
    const m = /^\/repos\/o\/([^/]+)(\/.*)?$/.exec(pathname)
    const r = m ? remote.get(m[1] as string) : undefined
    if (!r) return json({}, 404)
    const rest = m?.[2] ?? ''
    if (rest === '') return json({ default_branch: 'main' })
    if (rest === '/pulls/1' && new Headers(init?.headers).get('accept') === 'application/vnd.github.diff')
      return json(
        r.diff ??
          sh(
            'git diff --no-color --no-ext-diff -M "$(git merge-base refs/remotes/origin/main HEAD)" HEAD',
            r.dir,
          ).saida,
      )
    if (rest === '/pulls/1')
      return json({
        head: {
          sha: r.headSha ?? sh('git rev-parse HEAD', r.dir).saida.trim(),
          ref: sh('git rev-parse --abbrev-ref HEAD', r.dir).saida.trim(),
        },
        base: { ref: r.base ?? 'main' },
        title: 'feat: muda a',
        body: 'Only changes a.',
      })
    if (rest === '/pulls/1/files') return json(r.arquivos)
    if (rest === '/contents/broto.json') return r.contrato ? json(r.contrato) : json({}, 404)
    if (rest === '/commits') return json(r.titulos.map((x) => ({ parents: [{}], commit: { message: x } })))
    return json({}, 404)
  }
  let token: string | null = 'tok'
  const ctx = {
    db,
    agente: agent,
    execucao: e,
    pasta: folder,
    avisa: () => {},
    partes: [],
    enfileira: () => {},
    comandos: { segundos: 60, maxSaidaKb: 64 },
    credencialGit: async () => token,
    rede: { resolver: async () => ['140.82.112.5'], fetch: fakeGithub },
  }

  /** O que o GitHub tem (contrato do principal) e a pasta do agente (que pode mentir). */
  function project(name: string, level: number | null, commits: number, extra: Partial<RemoteFake> = {}) {
    const dir = join(folder, name)
    mkdirSync(dir, { recursive: true })
    sh(
      `git init -q -b main && git config user.email a@b.c && git config user.name a && git remote add origin https://github.com/o/${name}.git && git commit -q --allow-empty -m inicio && git update-ref refs/remotes/origin/main HEAD && git symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/main`,
      dir,
    )
    remote.set(name, {
      dir,
      contrato: level === null ? null : { ...contract('true'), confianca: { nivel: level } },
      titulos: Array.from({ length: commits }, (_, i) => `feat: ${i}`),
      arquivos: [{ filename: 'src/a.ts' }],
      ...extra,
    })
    return dir
  }
  const verify = (relFolder: string, times = 1) =>
    (async () => {
      for (let i = 0; i < times; i++)
        await (tool('check_project') as NonNullable<ReturnType<typeof tool>>).executa(ctx, {
          pasta: relFolder,
        })
    })()
  const merge = (relFolder: string) =>
    prGateBefore(ctx, 'run_command', { comando: `cd ${relFolder} && gh pr merge 1 --squash` })
  const mergeAppByThe = (repo: string) =>
    prGateBefore(ctx, 'github__merge_pull_request', { owner: 'o', repo, pullNumber: 1, head: 'main' })
  /** local com o contrato em dia no clone (o que o agente vê), para a verificação passar */
  const cloneContract = (dir: string, level: number) => {
    writeFileSync(
      join(dir, 'broto.json'),
      JSON.stringify({ ...contract('true'), confianca: { nivel: level } }),
    )
    sh('git add -A && git commit -qm "contrato"', dir)
  }
  const bia = db.createAgent(w.id, {
    nome: 'Bia',
    funcao: 'QA',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    responsavelId: p.id,
  })
  const ctxBia = {
    ...ctx,
    agente: bia,
    execucao: db.createRun({ workspaceId: w.id, agenteId: bia.id, pedido: 'verificar' }),
  }
  const verifyPr = (c: typeof ctx, relFolder: string, verdict = 'aprova') =>
    (tool('verify_pr') as NonNullable<ReturnType<typeof tool>>).executa(c, {
      pasta: relFolder,
      numero: 1,
      veredito: verdict,
      motivo: verdict === 'aprova' ? 'does what it says' : 'changes what it does not say',
      auditoria: 'src/a.ts changes the text; the description says the same',
      prova: 'rodei os testes e passaram',
    })
  const biaCopy = (name: string) => {
    const destination = `${name}-bia`
    sh(`git worktree add -q --detach ${join(folder, destination)} HEAD`, join(folder, name))
    return destination
  }

  test('level 0 on the main branch: the agent does not merge', async () => {
    project('nivel0', 0, 12)
    expect(await merge('nivel0')).toContain('the person is who merges')
  })

  test('level 3 with a proven loop: merges; and the contract that passed becomes proof of the task', async () => {
    const dir = project('nivel3', 3, 12)
    cloneContract(dir, 3)
    await verify('nivel3', 5)
    expect(String(await verifyPr(ctxBia, biaCopy('nivel3')))).toContain('you approved PR 1')
    expect(await merge('nivel3')).toBeNull()
    expect(await mergeAppByThe('nivel3')).toBeNull()
    expect(db.task(t.id)?.provas.some((x) => x.titulo === 'O contrato do projeto passou')).toBe(true)
    expect(
      db.events(w.id, 10, { tipo: 'contrato.verificado', dado: ['repositorio', 'o/nivel3'] }),
    ).toHaveLength(6)
  })

  test('level 3 without an independent verifier: does not merge and says what is missing', async () => {
    const dir = project('sem-verificador', 3, 12)
    cloneContract(dir, 3)
    await verify('sem-verificador', 5)
    const r = await merge('sem-verificador')
    expect(r).toContain('another agent must verify')
    expect(r).toContain('nobody on the team can verify')
  })

  test('the author does not self-verify', async () => {
    const dir = project('auto', 2, 12)
    cloneContract(dir, 2)
    await verify('auto', 5)
    db.updateTask(t.id, {
      provas: [
        ...(db.task(t.id)?.provas ?? []),
        { id: 'prova-auto', tipo: 'saida', titulo: 'Os testes passaram', texto: 'ok', em: 0 },
      ],
    })
    expect(String(await verifyPr(ctx, 'auto'))).toContain('You cannot verify PR 1')
    expect(String(await verifyPr(ctx, biaCopy('auto')))).toContain('You cannot verify PR 1')
    expect(await merge('auto')).toContain('another agent must verify')
  })

  test('a clean rebase keeps the verdict; changing the content asks for another', async () => {
    const dir = project('rebase', 3, 12)
    cloneContract(dir, 3)
    writeFileSync(join(dir, 'src.txt'), 'um\n')
    sh('git add -A && git commit -qm "feat: um"', dir)
    await verify('rebase', 5)
    const copy = biaCopy('rebase')
    expect(String(await verifyPr(ctxBia, copy))).toContain('you approved')
    expect(await merge('rebase')).toBeNull()

    sh(
      'git checkout -q -b novo-main refs/remotes/origin/main && echo x > outro.txt && git add -A && git commit -qm "feat: outro" && git update-ref refs/remotes/origin/main HEAD && git checkout -q main && git rebase -q novo-main',
      dir,
    )
    expect(sh('git log --oneline -1 -- outro.txt', dir).saida).toContain('feat: outro')
    expect(await mergeAppByThe('rebase')).toBeNull()
    expect(await merge('rebase')).toBeNull()

    writeFileSync(join(dir, 'src.txt'), 'um mudou\n')
    sh('git add -A && git commit -qm "feat: muda"', dir)
    expect(await mergeAppByThe('rebase')).toContain('did not see check_project')
    expect(await merge('rebase')).toContain('another agent must verify')
  })

  test('a verdict that fails holds the merge', async () => {
    const dir = project('reprova', 3, 12)
    cloneContract(dir, 3)
    await verify('reprova', 5)
    expect(String(await verifyPr(ctxBia, biaCopy('reprova'), 'reprova'))).toContain('is rejected')
    expect(await merge('reprova')).toContain('Bia rejected')
  })

  test("the verifier's copy must be at the PR tip", async () => {
    const dir = project('ponta', 3, 12)
    cloneContract(dir, 3)
    const copy = biaCopy('ponta')
    sh('echo y > novo.txt && git add -A && git commit -qm "feat: depois"', dir)
    expect(String(await verifyPr(ctxBia, copy))).toContain('Update the copy')
  })

  test('level 1: the verdict changes nothing, the person merges', async () => {
    const dir = project('nivel1', 1, 12)
    cloneContract(dir, 1)
    await verify('nivel1', 5)
    expect(String(await verifyPr(ctxBia, biaCopy('nivel1')))).toContain('you approved')
    expect(await merge('nivel1')).toContain('the person is who merges')
  })

  test('contrato.verificado carries who verified and in what role', async () => {
    const dir = project('evento', 3, 12)
    cloneContract(dir, 3)
    await verify('evento')
    await verifyPr(ctxBia, biaCopy('evento'))
    const events = db.events(w.id, 10, { tipo: 'contrato.verificado', dado: ['repositorio', 'o/evento'] })
    const data = events.map((e) => e.dados as Record<string, unknown>)
    const ofAuthor = data.find((d) => d.papel === 'autor')
    const ofVerifier = data.find((d) => d.papel === 'verificador')
    expect(ofAuthor?.verificadorId).toBe(agent.id)
    expect(ofAuthor?.regrasNoContrato).toBe(1)
    expect(ofVerifier).toMatchObject({
      verificadorId: bia.id,
      verificador: 'Bia',
      veredito: 'approve',
      numero: 1,
      ok: true,
      regrasNoContrato: 1,
    })
    expect(ofVerifier?.patchId).toBe(ofAuthor?.patchId)
    expect(String(ofVerifier?.patchId)).toMatch(/^[0-9a-f]{40}$/)
  })

  test('forging refs/remotes/origin/main or swapping origin does not change the level read', async () => {
    const dir = project('forja', 0, 12)
    cloneContract(dir, 3)
    // o agente forja a ref do remoto com um contrato de nível 3
    sh(
      'git update-ref refs/remotes/origin/main HEAD && git symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/main',
      dir,
    )
    await verify('forja', 5)
    expect(await merge('forja')).toContain('level 0')
    // e troca o origin por um remoto local que ele controla
    const fake = join(folder, 'forja-falso.git')
    sh(
      `git init -q --bare -b main ${fake} && git remote set-url origin ${fake} && git push -q origin main`,
      dir,
    )
    expect(await merge('forja')).toContain('is not a GitHub repository')
  })

  test("raising the level only on the agent's branch does not count", async () => {
    const dir = project('sobe', 0, 12)
    cloneContract(dir, 3)
    await verify('sobe', 5)
    expect(await merge('sobe')).toContain('level 0')
  })

  test('with many reverts on the main branch, it does not merge', async () => {
    const dir = project('reverte', 3, 0, {
      titulos: [
        ...Array.from({ length: 10 }, (_, i) => `feat: ${i}`),
        'Revert "a"',
        'Revert "b"',
        'Revert "c"',
      ],
    })
    cloneContract(dir, 3)
    await verify('reverte', 5)
    expect(await merge('reverte')).toContain('reverted')
  })

  for (const file of [
    'broto.json',
    'broto.ratchet.json',
    'docs/mapa-de-funcoes.json',
    'provas/inicio.json',
    '.github/workflows/ci.yml',
  ])
    test(`a PR that changes ${file} has no automatic merge`, async () => {
      const name = `sens-${file.replace(/\W/g, '')}`
      const dir = project(name, 3, 12, { arquivos: [{ filename: 'src/a.ts' }, { filename: file }] })
      cloneContract(dir, 3)
      await verify(name, 5)
      expect(await merge(name)).toContain('defines the project trust')
      expect(await mergeAppByThe(name)).toContain('defines the project trust')
    })

  test('renaming a trusted file also counts', async () => {
    const dir = project('renomeia', 3, 12, {
      arquivos: [{ filename: 'docs/outro.json', previous_filename: 'docs/mapa-de-funcoes.json' }],
    })
    cloneContract(dir, 3)
    await verify('renomeia', 5)
    expect(await merge('renomeia')).toContain('defines the project trust')
  })

  test('the check must be for the commit GitHub has on the PR', async () => {
    const dir = project('outro-commit', 3, 12, {
      headSha: 'a'.repeat(40),
      diff: 'diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-a\n+outro\n',
    })
    cloneContract(dir, 3)
    await verify('outro-commit', 5)
    expect(await merge('outro-commit')).toContain('did not pass on the commit GitHub has')
  })

  test('a PR that does not go to the main branch does not merge', async () => {
    const dir = project('base-outra', 3, 12, { base: 'release' })
    cloneContract(dir, 3)
    await verify('base-outra', 5)
    expect(await merge('base-outra')).toContain('not to main')
  })

  test('without GitHub connected to the team, it does not merge', async () => {
    const dir = project('sem-token', 3, 12)
    cloneContract(dir, 3)
    await verify('sem-token', 5)
    token = null
    try {
      expect(await merge('sem-token')).toContain('without GitHub connected')
    } finally {
      token = 'tok'
    }
  })

  test('the app does not merge without check_project on the same commit, at any level', async () => {
    const dir = project('app-sem', 3, 12)
    cloneContract(dir, 3)
    expect(await mergeAppByThe('app-sem')).toContain('did not see check_project')
    await verify('app-sem')
    // outro commit depois da conferência: a conferência velha não vale
    sh('echo x > novo && git add -A && git commit -qm "feat: novo"', dir)
    expect(await mergeAppByThe('app-sem')).toContain('did not see check_project')
  })

  test('the app merges a repository without broto.json only after checking', async () => {
    project('sem-contrato', null, 0)
    expect(await mergeAppByThe('sem-contrato')).toContain('did not see check_project')
    await verify('sem-contrato')
    expect(await mergeAppByThe('sem-contrato')).toBeNull()
  })
})

describe('PR number in gh pr merge', () => {
  test('reads the number or the address', () => {
    expect(mergeNumber('gh pr merge 12 --squash')).toBe(12)
    expect(mergeNumber('cd x && gh pr merge https://github.com/o/r/pull/7')).toBe(7)
    expect(mergeNumber('gh pr merge --squash')).toBeNull()
  })
})
