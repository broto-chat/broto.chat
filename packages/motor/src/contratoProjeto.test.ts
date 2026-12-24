import { describe, expect, setDefaultTimeout, test } from 'bun:test'
import { chmodSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { autoresDoPr } from './autoriaPr'
import {
  abrePrPeloApp,
  abrePrPeloGh,
  pastaDoComando,
  RegistroVerificacoes,
  repositorioDoRemoto,
  textoDaVerificacao,
  verificacoes,
  verificaProjeto,
} from './contratoProjeto'
import { ferramenta } from './ferramentas'
import { numeroDoMerge, portaoAntesDoPr } from './ferramentas/comandos'

// git de verdade: sob carga da máquina cada teste passa de 5 s
setDefaultTimeout(30_000)

const pasta = realpathSync(pastaTemporaria('broto-contrato-'))
process.on('exit', () => rmSync(pasta, { recursive: true, force: true }))
const env = { PATH: process.env.PATH ?? '', HOME: pasta, GIT_CONFIG_NOSYSTEM: '1' }

const sh = (c: string, cwd = pasta) => {
  const p = Bun.spawnSync(['sh', '-c', c], { cwd, env, stdout: 'pipe', stderr: 'pipe' })
  return { codigo: p.exitCode ?? 1, saida: `${p.stdout}${p.stderr}`, estouro: null }
}
const rodar = async (c: string) => sh(c)

function repo(nome: string, contrato: object | null, arquivos: Record<string, string> = {}) {
  const dir = join(pasta, nome)
  mkdirSync(dir, { recursive: true })
  for (const [k, v] of Object.entries(arquivos)) {
    mkdirSync(join(dir, k, '..'), { recursive: true })
    writeFileSync(join(dir, k), v)
  }
  if (contrato) writeFileSync(join(dir, 'broto.json'), JSON.stringify(contrato))
  sh(
    'git init -q -b main && git config user.email a@b.c && git config user.name a && git remote add origin git@github.com:Time/App.git && git add -A && git commit -qm x',
    dir,
  )
  return dir
}

const contrato = (portao: string) => ({
  versao: 1,
  portoes: [{ nome: 'testes', comando: portao, segundos: 20 }],
  regras: [
    {
      id: 'sem-cor',
      padrao: '#[0-9a-f]{6}',
      arquivos: ['src/*'],
      mensagem: 'Use token.',
      exemplos: { casa: ['#a1b2c3'], naoCasa: ['var(--cor)'] },
    },
  ],
})

describe('reading the command and the remote', () => {
  test('finds the cd folder and the gh pr', () => {
    expect(pastaDoComando('cd app && gh pr create --fill')).toBe('app')
    expect(pastaDoComando("cd 'meu app'; gh pr create")).toBe('meu app')
    expect(pastaDoComando('gh pr create')).toBe('.')
    expect(abrePrPeloGh('cd x && gh pr create --draft')).toBe(true)
    expect(abrePrPeloGh('gh pr merge 3 --squash')).toBe(true)
    expect(abrePrPeloGh('gh pr view 3')).toBe(false)
    expect(abrePrPeloApp('github__create_pull_request')).toBe(true)
    expect(abrePrPeloApp('github__list_pull_requests')).toBe(false)
  })

  test('owner and repository of the remote', () => {
    expect(repositorioDoRemoto('git@github.com:Time/App.git')).toBe('time/app')
    expect(repositorioDoRemoto('https://github.com/time/app')).toBe('time/app')
    expect(repositorioDoRemoto('https://gitlab.com/time/app')).toBeNull()
  })
})

describe('verificaProjeto', () => {
  test("environment: the requested Node goes in the gates' PATH and the agent reads how to use it", async () => {
    const so = process.platform === 'darwin' ? 'darwin' : 'linux'
    const arq = process.arch === 'arm64' ? 'arm64' : 'x64'
    const bin = join(pasta, '.cache', 'broto', 'node', `node-v999.1.0-${so}-${arq}`, 'bin')
    mkdirSync(bin, { recursive: true })
    writeFileSync(join(bin, 'node'), '#!/bin/sh\necho v999.1.0\n')
    chmodSync(join(bin, 'node'), 0o755)
    const dir = repo('ambiente', {
      ...contrato('node --version | grep -q v999.1.0'),
      ambiente: { node: '999' },
    })
    const v = await verificaProjeto(rodar, dir, true)
    expect(v.portoes).toEqual([{ nome: 'testes', ok: true, saida: '' }])
    expect(v.ambiente).toEqual([bin])
    expect(textoDaVerificacao(v, 1)).toContain(`export PATH='${bin}':"$PATH"`)
  })

  test('environment that does not prepare comes before the gates', async () => {
    const dir = repo('ambiente-quebrado', {
      ...contrato('touch rodou'),
      ambiente: { preparar: [{ nome: 'jq', confere: 'false', instala: 'echo sem rede; exit 1' }] },
    })
    const v = await verificaProjeto(rodar, dir, true)
    expect(v.ok).toBe(false)
    expect(v.portoes.map((p) => [p.nome, p.ok])).toEqual([['ambiente', false]])
    expect(textoDaVerificacao(v, 1)).toContain('the instala of jq failed')
    expect(sh('test -f rodou', dir).codigo).toBe(1)
  })

  test('without broto.json: passes, no contract', async () => {
    const dir = repo('sem', null, { 'a.txt': 'x' })
    const v = await verificaProjeto(rodar, dir, true)
    expect(v.contrato).toBeNull()
    expect(v.ok).toBe(true)
    expect(textoDaVerificacao(v, 1)).toContain('has no broto.json')
  })

  test('a broken rule and a failing gate come back with what to fix', async () => {
    const dir = repo('quebra', contrato('echo falhou && exit 1'), { 'src/a.ts': "const c = '#abcdef'\n" })
    const v = await verificaProjeto(rodar, dir, true)
    expect(v.ok).toBe(false)
    expect(v.repositorio).toBe('time/app')
    expect(v.piorou).toEqual([{ regra: 'sem-cor', arquivo: 'src/a.ts', antes: 0, agora: 1 }])
    const t = textoDaVerificacao(v, 1)
    expect(t).toContain('Regra sem-cor: Use token.')
    expect(t).toContain('Gate testes failed')
    expect(t).toContain('failed')
    expect(textoDaVerificacao(v, 3)).toContain('Stop here')
  })

  test('an old case in the ratchet passes; a new file outside the ratchet does not', async () => {
    const dir = repo('catraca', contrato('true'), {
      'src/a.ts': "'#abcdef'\n",
      'broto.catraca.json': JSON.stringify({ 'sem-cor': { 'src/a.ts': 1 } }),
    })
    expect((await verificaProjeto(rodar, dir, true)).ok).toBe(true)
    writeFileSync(join(dir, 'src/b.ts'), "'#123456'\n")
    const v = await verificaProjeto(rodar, dir, false)
    expect(v.ok).toBe(false)
    expect(v.portoes).toEqual([])
  })

  test('a rule without examples passes with a warning until the deadline and fails after; an example that misbehaves blocks', async () => {
    const semExemplos = {
      ...contrato('true'),
      regras: [{ id: 'sem-cor', padrao: '#[0-9a-f]{6}', arquivos: ['src/*'], mensagem: 'Use token.' }],
    }
    const semExemplo = repo('sem-exemplo', semExemplos, { 'src/a.ts': 'ok\n' })
    const antes = Date.parse('2027-03-31T23:00:00-03:00')
    const v1 = await verificaProjeto(rodar, semExemplo, false, antes)
    expect(v1.ok).toBe(true)
    expect(v1.semExemplos).toEqual(['sem-cor'])
    expect(textoDaVerificacao(v1, 1)).toContain('Rule(s) without examples: sem-cor')
    expect(textoDaVerificacao(v1, 1)).toContain('Until 31/03/2027 it is a warning')
    const depois = await verificaProjeto(rodar, semExemplo, false, Date.parse('2027-04-01T00:00:00-03:00'))
    expect(depois.ok).toBe(false)
    expect(depois.errosDoContrato[0]).toContain('missing the exemplos')

    const comExemplo = (casa: string[]) => ({
      ...contrato('true'),
      regras: [
        {
          id: 'sem-espaco',
          padrao: 'a[[:space:]]b',
          arquivos: ['src/*'],
          mensagem: 'Junte.',
          exemplos: { casa, naoCasa: ['a:b'] },
        },
      ],
    })
    const boa = await verificaProjeto(
      rodar,
      repo('exemplo-bom', comExemplo(['a b']), { 'src/a.ts': 'ok\n' }),
      false,
    )
    expect(boa.ok).toBe(true)
    expect(boa.semExemplos).toEqual([])
    const ruim = await verificaProjeto(
      rodar,
      repo('exemplo-ruim', comExemplo(['ab']), { 'src/a.ts': 'ok\n' }),
      false,
    )
    expect(ruim.ok).toBe(false)
    expect(ruim.falhasDosExemplos).toEqual(['rule sem-espaco: the example "ab" should be caught and is not'])
    expect(textoDaVerificacao(ruim, 1)).toContain('do not prove what they say')
  })

  test('size rule: an old large file does not grow and a new file does not exceed the limit', async () => {
    const dir = repo(
      'tamanho',
      {
        ...contrato('true'),
        regras: [
          {
            id: 'arquivo-grande',
            tipo: 'linhas',
            limite: 3,
            arquivos: ['src/*'],
            mensagem: 'Quebre o arquivo.',
            exemplos: { casa: [4], naoCasa: [3] },
          },
        ],
      },
      {
        'src/a.ts': '1\n2\n3\n4\n5\n',
        'broto.catraca.json': JSON.stringify({ 'arquivo-grande': { 'src/a.ts': 5 } }),
      },
    )
    expect((await verificaProjeto(rodar, dir, false)).ok).toBe(true)
    writeFileSync(join(dir, 'src/a.ts'), '1\n2\n3\n4\n5\n6\n')
    writeFileSync(join(dir, 'src/b.ts'), '1\n2\n3\n4\n')
    const v = await verificaProjeto(rodar, dir, false)
    expect(v.ok).toBe(false)
    expect(v.piorou).toEqual([
      { regra: 'arquivo-grande', arquivo: 'src/a.ts', antes: 5, agora: 6 },
      { regra: 'arquivo-grande', arquivo: 'src/b.ts', antes: 0, agora: 4 },
    ])
    expect(v.relatorioRegras).toContain('4 lines (limit 3)')
  })

  test('an invalid contract does not pass', async () => {
    const dir = repo('invalido', { versao: 2 })
    const v = await verificaProjeto(rodar, dir, true)
    expect(v.ok).toBe(false)
    expect(textoDaVerificacao(v, 1)).toContain('broto.json')
  })
})

describe('verification record', () => {
  test('counts the attempts that failed and resets when it passes', () => {
    let t = 0
    const r = new RegistroVerificacoes(() => t)
    const v = {
      raiz: '/r',
      sha: 'a',
      ramo: 'feat/x',
      repositorio: 'time/app',
      contrato: { versao: 1 as const, portoes: [], regras: [] },
      errosDoContrato: [],
      piorou: [],
      melhorou: [],
      relatorioRegras: '',
      falhasDosExemplos: [],
      semExemplos: [],
      portoes: [],
      ok: false,
    }
    expect(r.anota('ag', 'e1', v)).toBe(1)
    expect(r.anota('ag', 'e1', v)).toBe(2)
    expect(r.passouNoCommit('ag', '/r', 'a')).toBe(false)
    expect(r.anota('ag', 'e1', { ...v, ok: true })).toBe(0)
    expect(r.passouNoCommit('ag', '/r', 'a')).toBe(true)
    expect(r.passouNoRamo('ag', 'Time/App', 'feat/x')).toBe(true)
    expect(r.temContrato('time/app')).toBe(true)
    t = 7 * 3_600_000
    expect(r.passouNoCommit('ag', '/r', 'a')).toBe(false)
  })
})

describe('author check by patch-id', () => {
  test('passes on the same content and not on another', () => {
    const r = new RegistroVerificacoes(() => 0)
    r.anota('ag', 'e1', {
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
    expect(r.passouNoPatch('ag', 'Time/App', 'p1')).toBe(true)
    expect(r.passouNoPatch('ag', 'time/app', 'p2')).toBe(false)
  })
})

describe('the PR only goes out with the contract passing', () => {
  const db = new Banco()
  const p = db.criaPessoa('a@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const agente = db.criaAgente(w.id, {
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
    agente,
    execucao: { id: 'x-pr' } as never,
    pasta,
    avisa: () => {},
    partes: [],
    enfileira: () => {},
    comandos: { segundos: 30, maxSaidaKb: 64 },
  }

  test('gh pr create in a repository with a broken rule does not run gh', async () => {
    repo('pr', contrato('true'), { 'src/a.ts': "'#abcdef'\n" })
    const r = String(
      await (ferramenta('rodar_comando') as NonNullable<ReturnType<typeof ferramenta>>).executa(ctx, {
        comando: 'cd pr && gh pr create --fill',
      }),
    )
    expect(r).toContain('The PR was not opened')
    expect(r).toContain('Regra sem-cor')
  })

  test('with the contract passing on the commit, the gate releases', async () => {
    const dir = repo('pr-ok', contrato('true'), { 'src/a.ts': 'ok\n' })
    expect(
      await portaoAntesDoPr(ctx, 'rodar_comando', { comando: 'cd pr-ok && gh pr create --fill' }),
    ).toBeNull()
    const sha = sh('git rev-parse HEAD', dir).saida.trim()
    expect(verificacoes.passouNoCommit(agente.id, dir, sha)).toBe(true)
  })

  test('through the app: a repository with a contract and a branch without verification is blocked', async () => {
    const b = await portaoAntesDoPr(ctx, 'github__create_pull_request', {
      owner: 'time',
      repo: 'app',
      head: 'outro',
    })
    expect(b).toContain('has not passed it yet')
    expect(autoresDoPr(db, 'time/app', ['outro'], null).has(agente.id)).toBe(true)
    expect(
      await portaoAntesDoPr(ctx, 'github__create_pull_request', { owner: 'x', repo: 'y', head: 'z' }),
    ).toBeNull()
  })

  test('verificar_projeto returns the report', async () => {
    const r = String(
      await (ferramenta('verificar_projeto') as NonNullable<ReturnType<typeof ferramenta>>).executa(ctx, {
        pasta: 'pr-ok',
      }),
    )
    expect(r).toContain('Contract up to date')
  })
})

describe('a fix becomes a rule', () => {
  const db = new Banco()
  const p = db.criaPessoa('r@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const agente = db.criaAgente(w.id, {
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
    agente,
    execucao: { id: 'x-regra' } as never,
    pasta,
    avisa: () => {},
    partes: [],
    enfileira: () => {},
    comandos: { segundos: 30, maxSaidaKb: 64 },
  }
  const adiciona = (a: Record<string, unknown>) =>
    (ferramenta('adicionar_regra') as NonNullable<ReturnType<typeof ferramenta>>).executa(ctx, a)

  test("without a contract, the project gets one; today's cases go into the ratchet and the new one blocks", async () => {
    const dir = repo('regra', null, {
      'src/a.ts': 'antigo(f)\nantigo(g)\n',
      'src/b.ts': 'ok\n',
    })
    const r = String(
      await adiciona({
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
    expect((await verificaProjeto(rodar, dir, false)).ok).toBe(true)
    writeFileSync(join(dir, 'src/b.ts'), 'antigo(h)\n')
    const v = await verificaProjeto(rodar, dir, false)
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
      await adiciona({
        pasta: 'nasce',
        id: 'sem-antigo',
        padrao: 'antigo\\(',
        arquivos: ['src/*.ts'],
        mensagem: 'Use o novo.',
        exemplos: { casa: ['antigo(x)'], naoCasa: ['novo(x)'] },
      }),
    )
    expect(r).toContain('rules for any codebase: sem-any, checagem-desligada, timer-zero')
    const c = JSON.parse(sh('cat broto.json', dir).saida)
    expect(c.regras.map((x: { id: string }) => x.id)).toEqual([
      'sem-any',
      'checagem-desligada',
      'timer-zero',
      'console-solto',
      'todo-sem-dono',
      'sem-comentario',
      'arquivo-grande',
      'sem-antigo',
    ])
    const catraca = JSON.parse(sh('cat broto.catraca.json', dir).saida)
    expect(catraca['sem-any']).toEqual({ 'src/a.ts': 1 })
    expect(catraca['checagem-desligada']).toEqual({ 'app.py': 1 })
    expect(catraca['sem-comentario']).toEqual({ 'src/a.ts': 1 })
    expect((await verificaProjeto(rodar, dir, false)).ok).toBe(true)
    writeFileSync(join(dir, 'src/b.ts'), 'export const f = (a: any) => a\n')
    const v = await verificaProjeto(rodar, dir, false)
    expect(v.piorou.map((m) => `${m.regra} ${m.arquivo}`)).toEqual(['sem-any src/b.ts'])
  })

  test('a rule without examples or with an example that misbehaves writes nothing', async () => {
    const dir = repo('regra-sem-prova', contrato('true'), { 'src/a.ts': 'x\n' })
    const pede = (exemplos?: object) =>
      adiciona({
        pasta: 'regra-sem-prova',
        id: 'sem-x',
        padrao: 'x\\(',
        arquivos: ['src/*'],
        mensagem: 'm',
        exemplos,
      })
    await expect(pede()).rejects.toThrow('exemplos.casa')
    await expect(pede({ casa: ['x()', 'y()'], naoCasa: ['x'] })).rejects.toThrow(
      'the example "y()" should be caught and is not',
    )
    expect(sh('git status --porcelain', dir).saida.trim()).toBe('')
  })

  test("lines rule: today's large file goes into the ratchet and does not grow", async () => {
    const grande = Array.from({ length: 30 }, (_, i) => `${i}`).join('\n')
    const dir = repo('linhas', contrato('true'), { 'src/a.ts': `${grande}\n`, 'src/b.ts': 'ok\n' })
    const pede = (exemplos: object, limite: unknown = 20) =>
      adiciona({
        pasta: 'linhas',
        id: 'arquivo-grande',
        tipo: 'linhas',
        limite,
        arquivos: ['src/*.ts'],
        mensagem: 'Quebre o arquivo.',
        exemplos,
      })
    await expect(pede({ casa: ['10'], naoCasa: ['20'] })).rejects.toThrow(
      'the example "10 lines" should be caught',
    )
    await expect(pede({ casa: [21], naoCasa: [20] }, 'muitas')).rejects.toThrow('limite')
    expect(sh('git status --porcelain', dir).saida.trim()).toBe('')
    const r = String(await pede({ casa: ['21', 500], naoCasa: [20, 1] }))
    expect(r).toContain('1 file(s) above 20 lines, with 30 lines in the ratchet')
    const c = JSON.parse(sh('cat broto.json', dir).saida)
    expect(c.regras.at(-1)).toEqual({
      id: 'arquivo-grande',
      arquivos: ['src/*.ts'],
      mensagem: 'Quebre o arquivo.',
      tipo: 'linhas',
      limite: 20,
      exemplos: { casa: [21, 500], naoCasa: [20, 1] },
    })
    expect(JSON.parse(sh('cat broto.catraca.json', dir).saida)['arquivo-grande']).toEqual({ 'src/a.ts': 30 })
    expect((await verificaProjeto(rodar, dir, false)).ok).toBe(true)
    writeFileSync(join(dir, 'src/a.ts'), `${grande}\n31\n`)
    writeFileSync(join(dir, 'src/c.ts'), `${grande}\n`)
    const v = await verificaProjeto(rodar, dir, false)
    expect(v.piorou.map((m) => `${m.arquivo} ${m.antes}->${m.agora}`)).toEqual([
      'src/a.ts 30->31',
      'src/c.ts 0->30',
    ])
  })

  test('an invalid rule writes nothing', async () => {
    repo('regra-ruim', contrato('true'), { 'src/a.ts': 'x\n' })
    await expect(
      adiciona({ pasta: 'regra-ruim', id: 'Sem Hifen', padrao: 'x', arquivos: ['src/*'], mensagem: 'm' }),
    ).rejects.toThrow('id')
    expect(sh('git status --porcelain', join(pasta, 'regra-ruim')).saida.trim()).toBe('')
  })
})

interface RemotoFalso {
  dir: string
  contrato: object | null
  titulos: string[]
  arquivos: { filename: string; previous_filename?: string }[]
  base?: string
  headSha?: string
  diff?: string
}

describe('merge on its own only with what GitHub says', () => {
  const db = new Banco()
  const p = db.criaPessoa('j@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const agente = db.criaAgente(w.id, {
    nome: 'Caio',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    responsavelId: p.id,
  })
  const t = db.criaTarefa({ workspaceId: w.id, titulo: 'Juntar', agenteId: agente.id })
  const e = db.criaExecucao({ workspaceId: w.id, agenteId: agente.id, tarefaId: t.id, pedido: 'x' })
  const remotos = new Map<string, RemotoFalso>()
  const json = (v: unknown, status = 200) =>
    new Response(typeof v === 'string' ? v : JSON.stringify(v), { status })
  const githubFalso = async (url: string, init?: RequestInit) => {
    const { pathname } = new URL(url)
    const m = /^\/repos\/o\/([^/]+)(\/.*)?$/.exec(pathname)
    const r = m ? remotos.get(m[1] as string) : undefined
    if (!r) return json({}, 404)
    const resto = m?.[2] ?? ''
    if (resto === '') return json({ default_branch: 'main' })
    if (resto === '/pulls/1' && new Headers(init?.headers).get('accept') === 'application/vnd.github.diff')
      return json(
        r.diff ??
          sh(
            'git diff --no-color --no-ext-diff -M "$(git merge-base refs/remotes/origin/main HEAD)" HEAD',
            r.dir,
          ).saida,
      )
    if (resto === '/pulls/1')
      return json({
        head: {
          sha: r.headSha ?? sh('git rev-parse HEAD', r.dir).saida.trim(),
          ref: sh('git rev-parse --abbrev-ref HEAD', r.dir).saida.trim(),
        },
        base: { ref: r.base ?? 'main' },
        title: 'feat: muda a',
        body: 'Only changes a.',
      })
    if (resto === '/pulls/1/files') return json(r.arquivos)
    if (resto === '/contents/broto.json') return r.contrato ? json(r.contrato) : json({}, 404)
    if (resto === '/commits') return json(r.titulos.map((x) => ({ parents: [{}], commit: { message: x } })))
    return json({}, 404)
  }
  let token: string | null = 'tok'
  const ctx = {
    db,
    agente,
    execucao: e,
    pasta,
    avisa: () => {},
    partes: [],
    enfileira: () => {},
    comandos: { segundos: 60, maxSaidaKb: 64 },
    credencialGit: async () => token,
    rede: { resolver: async () => ['140.82.112.5'], fetch: githubFalso },
  }

  /** O que o GitHub tem (contrato do principal) e a pasta do agente (que pode mentir). */
  function projeto(nome: string, nivel: number | null, commits: number, extra: Partial<RemotoFalso> = {}) {
    const dir = join(pasta, nome)
    mkdirSync(dir, { recursive: true })
    sh(
      `git init -q -b main && git config user.email a@b.c && git config user.name a && git remote add origin https://github.com/o/${nome}.git && git commit -q --allow-empty -m inicio && git update-ref refs/remotes/origin/main HEAD && git symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/main`,
      dir,
    )
    remotos.set(nome, {
      dir,
      contrato: nivel === null ? null : { ...contrato('true'), confianca: { nivel } },
      titulos: Array.from({ length: commits }, (_, i) => `feat: ${i}`),
      arquivos: [{ filename: 'src/a.ts' }],
      ...extra,
    })
    return dir
  }
  const verifica = (pastaRel: string, vezes = 1) =>
    (async () => {
      for (let i = 0; i < vezes; i++)
        await (ferramenta('verificar_projeto') as NonNullable<ReturnType<typeof ferramenta>>).executa(ctx, {
          pasta: pastaRel,
        })
    })()
  const junta = (pastaRel: string) =>
    portaoAntesDoPr(ctx, 'rodar_comando', { comando: `cd ${pastaRel} && gh pr merge 1 --squash` })
  const juntaPeloApp = (repo: string) =>
    portaoAntesDoPr(ctx, 'github__merge_pull_request', { owner: 'o', repo, pullNumber: 1, head: 'main' })
  /** local com o contrato em dia no clone (o que o agente vê), para a verificação passar */
  const contratoNoClone = (dir: string, nivel: number) => {
    writeFileSync(join(dir, 'broto.json'), JSON.stringify({ ...contrato('true'), confianca: { nivel } }))
    sh('git add -A && git commit -qm "contrato"', dir)
  }
  const bia = db.criaAgente(w.id, {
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
    execucao: db.criaExecucao({ workspaceId: w.id, agenteId: bia.id, pedido: 'verificar' }),
  }
  const verificaPr = (c: typeof ctx, pastaRel: string, veredito = 'aprova') =>
    (ferramenta('verificar_pr') as NonNullable<ReturnType<typeof ferramenta>>).executa(c, {
      pasta: pastaRel,
      numero: 1,
      veredito,
      motivo: veredito === 'aprova' ? 'does what it says' : 'changes what it does not say',
      auditoria: 'src/a.ts changes the text; the description says the same',
      prova: 'rodei os testes e passaram',
    })
  const copiaDaBia = (nome: string) => {
    const destino = `${nome}-bia`
    sh(`git worktree add -q --detach ${join(pasta, destino)} HEAD`, join(pasta, nome))
    return destino
  }

  test('level 0 on the main branch: the agent does not merge', async () => {
    projeto('nivel0', 0, 12)
    expect(await junta('nivel0')).toContain('the person is who merges')
  })

  test('level 3 with a proven loop: merges; and the contract that passed becomes proof of the task', async () => {
    const dir = projeto('nivel3', 3, 12)
    contratoNoClone(dir, 3)
    await verifica('nivel3', 5)
    expect(String(await verificaPr(ctxBia, copiaDaBia('nivel3')))).toContain('you approved PR 1')
    expect(await junta('nivel3')).toBeNull()
    expect(await juntaPeloApp('nivel3')).toBeNull()
    expect(db.tarefa(t.id)?.provas.some((x) => x.titulo === 'O contrato do projeto passou')).toBe(true)
    expect(
      db.eventos(w.id, 10, { tipo: 'contrato.verificado', dado: ['repositorio', 'o/nivel3'] }),
    ).toHaveLength(6)
  })

  test('level 3 without an independent verifier: does not merge and says what is missing', async () => {
    const dir = projeto('sem-verificador', 3, 12)
    contratoNoClone(dir, 3)
    await verifica('sem-verificador', 5)
    const r = await junta('sem-verificador')
    expect(r).toContain('another agent must verify')
    expect(r).toContain('nobody on the team can verify')
  })

  test('the author does not self-verify', async () => {
    const dir = projeto('auto', 2, 12)
    contratoNoClone(dir, 2)
    await verifica('auto', 5)
    db.atualizaTarefa(t.id, {
      provas: [
        ...(db.tarefa(t.id)?.provas ?? []),
        { id: 'prova-auto', tipo: 'saida', titulo: 'Os testes passaram', texto: 'ok', em: 0 },
      ],
    })
    expect(String(await verificaPr(ctx, 'auto'))).toContain('You cannot verify PR 1')
    expect(String(await verificaPr(ctx, copiaDaBia('auto')))).toContain('You cannot verify PR 1')
    expect(await junta('auto')).toContain('another agent must verify')
  })

  test('a clean rebase keeps the verdict; changing the content asks for another', async () => {
    const dir = projeto('rebase', 3, 12)
    contratoNoClone(dir, 3)
    writeFileSync(join(dir, 'src.txt'), 'um\n')
    sh('git add -A && git commit -qm "feat: um"', dir)
    await verifica('rebase', 5)
    const copia = copiaDaBia('rebase')
    expect(String(await verificaPr(ctxBia, copia))).toContain('you approved')
    expect(await junta('rebase')).toBeNull()

    sh(
      'git checkout -q -b novo-main refs/remotes/origin/main && echo x > outro.txt && git add -A && git commit -qm "feat: outro" && git update-ref refs/remotes/origin/main HEAD && git checkout -q main && git rebase -q novo-main',
      dir,
    )
    expect(sh('git log --oneline -1 -- outro.txt', dir).saida).toContain('feat: outro')
    expect(await juntaPeloApp('rebase')).toBeNull()
    expect(await junta('rebase')).toBeNull()

    writeFileSync(join(dir, 'src.txt'), 'um mudou\n')
    sh('git add -A && git commit -qm "feat: muda"', dir)
    expect(await juntaPeloApp('rebase')).toContain('did not see verificar_projeto')
    expect(await junta('rebase')).toContain('another agent must verify')
  })

  test('a verdict that fails holds the merge', async () => {
    const dir = projeto('reprova', 3, 12)
    contratoNoClone(dir, 3)
    await verifica('reprova', 5)
    expect(String(await verificaPr(ctxBia, copiaDaBia('reprova'), 'reprova'))).toContain('is rejected')
    expect(await junta('reprova')).toContain('Bia rejected')
  })

  test("the verifier's copy must be at the PR tip", async () => {
    const dir = projeto('ponta', 3, 12)
    contratoNoClone(dir, 3)
    const copia = copiaDaBia('ponta')
    sh('echo y > novo.txt && git add -A && git commit -qm "feat: depois"', dir)
    expect(String(await verificaPr(ctxBia, copia))).toContain('Update the copy')
  })

  test('level 1: the verdict changes nothing, the person merges', async () => {
    const dir = projeto('nivel1', 1, 12)
    contratoNoClone(dir, 1)
    await verifica('nivel1', 5)
    expect(String(await verificaPr(ctxBia, copiaDaBia('nivel1')))).toContain('you approved')
    expect(await junta('nivel1')).toContain('the person is who merges')
  })

  test('contrato.verificado carries who verified and in what role', async () => {
    const dir = projeto('evento', 3, 12)
    contratoNoClone(dir, 3)
    await verifica('evento')
    await verificaPr(ctxBia, copiaDaBia('evento'))
    const eventos = db.eventos(w.id, 10, { tipo: 'contrato.verificado', dado: ['repositorio', 'o/evento'] })
    const dados = eventos.map((e) => e.dados as Record<string, unknown>)
    const doAutor = dados.find((d) => d.papel === 'autor')
    const doVerificador = dados.find((d) => d.papel === 'verificador')
    expect(doAutor?.verificadorId).toBe(agente.id)
    expect(doAutor?.regrasNoContrato).toBe(1)
    expect(doVerificador).toMatchObject({
      verificadorId: bia.id,
      verificador: 'Bia',
      veredito: 'approve',
      numero: 1,
      ok: true,
      regrasNoContrato: 1,
    })
    expect(doVerificador?.patchId).toBe(doAutor?.patchId)
    expect(String(doVerificador?.patchId)).toMatch(/^[0-9a-f]{40}$/)
  })

  test('forging refs/remotes/origin/main or swapping origin does not change the level read', async () => {
    const dir = projeto('forja', 0, 12)
    contratoNoClone(dir, 3)
    // o agente forja a ref do remoto com um contrato de nível 3
    sh(
      'git update-ref refs/remotes/origin/main HEAD && git symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/main',
      dir,
    )
    await verifica('forja', 5)
    expect(await junta('forja')).toContain('level 0')
    // e troca o origin por um remoto local que ele controla
    const falso = join(pasta, 'forja-falso.git')
    sh(
      `git init -q --bare -b main ${falso} && git remote set-url origin ${falso} && git push -q origin main`,
      dir,
    )
    expect(await junta('forja')).toContain('is not a GitHub repository')
  })

  test("raising the level only on the agent's branch does not count", async () => {
    const dir = projeto('sobe', 0, 12)
    contratoNoClone(dir, 3)
    await verifica('sobe', 5)
    expect(await junta('sobe')).toContain('level 0')
  })

  test('with many reverts on the main branch, it does not merge', async () => {
    const dir = projeto('reverte', 3, 0, {
      titulos: [
        ...Array.from({ length: 10 }, (_, i) => `feat: ${i}`),
        'Revert "a"',
        'Revert "b"',
        'Revert "c"',
      ],
    })
    contratoNoClone(dir, 3)
    await verifica('reverte', 5)
    expect(await junta('reverte')).toContain('reverted')
  })

  for (const arquivo of [
    'broto.json',
    'broto.catraca.json',
    'docs/mapa-de-funcoes.json',
    'provas/inicio.json',
    '.github/workflows/ci.yml',
  ])
    test(`a PR that changes ${arquivo} has no automatic merge`, async () => {
      const nome = `sens-${arquivo.replace(/\W/g, '')}`
      const dir = projeto(nome, 3, 12, { arquivos: [{ filename: 'src/a.ts' }, { filename: arquivo }] })
      contratoNoClone(dir, 3)
      await verifica(nome, 5)
      expect(await junta(nome)).toContain('defines the project trust')
      expect(await juntaPeloApp(nome)).toContain('defines the project trust')
    })

  test('renaming a trusted file also counts', async () => {
    const dir = projeto('renomeia', 3, 12, {
      arquivos: [{ filename: 'docs/outro.json', previous_filename: 'docs/mapa-de-funcoes.json' }],
    })
    contratoNoClone(dir, 3)
    await verifica('renomeia', 5)
    expect(await junta('renomeia')).toContain('defines the project trust')
  })

  test('the check must be for the commit GitHub has on the PR', async () => {
    const dir = projeto('outro-commit', 3, 12, {
      headSha: 'a'.repeat(40),
      diff: 'diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-a\n+outro\n',
    })
    contratoNoClone(dir, 3)
    await verifica('outro-commit', 5)
    expect(await junta('outro-commit')).toContain('did not pass on the commit GitHub has')
  })

  test('a PR that does not go to the main branch does not merge', async () => {
    const dir = projeto('base-outra', 3, 12, { base: 'release' })
    contratoNoClone(dir, 3)
    await verifica('base-outra', 5)
    expect(await junta('base-outra')).toContain('not to main')
  })

  test('without GitHub connected to the team, it does not merge', async () => {
    const dir = projeto('sem-token', 3, 12)
    contratoNoClone(dir, 3)
    await verifica('sem-token', 5)
    token = null
    try {
      expect(await junta('sem-token')).toContain('without GitHub connected')
    } finally {
      token = 'tok'
    }
  })

  test('the app does not merge without verificar_projeto on the same commit, at any level', async () => {
    const dir = projeto('app-sem', 3, 12)
    contratoNoClone(dir, 3)
    expect(await juntaPeloApp('app-sem')).toContain('did not see verificar_projeto')
    await verifica('app-sem')
    // outro commit depois da conferência: a conferência velha não vale
    sh('echo x > novo && git add -A && git commit -qm "feat: novo"', dir)
    expect(await juntaPeloApp('app-sem')).toContain('did not see verificar_projeto')
  })

  test('the app merges a repository without broto.json only after checking', async () => {
    projeto('sem-contrato', null, 0)
    expect(await juntaPeloApp('sem-contrato')).toContain('did not see verificar_projeto')
    await verifica('sem-contrato')
    expect(await juntaPeloApp('sem-contrato')).toBeNull()
  })
})

describe('PR number in gh pr merge', () => {
  test('reads the number or the address', () => {
    expect(numeroDoMerge('gh pr merge 12 --squash')).toBe(12)
    expect(numeroDoMerge('cd x && gh pr merge https://github.com/o/r/pull/7')).toBe(7)
    expect(numeroDoMerge('gh pr merge --squash')).toBeNull()
  })
})
