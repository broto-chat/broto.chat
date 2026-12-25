import { describe, expect, setDefaultTimeout, test } from 'bun:test'
import { mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { coreTranslator } from './catalogs/core'
import { verifyProject } from './projectContract'
import { tool } from './tools'

setDefaultTimeout(120_000)

const folder = realpathSync(temporaryFolder('broto-proposta-'))
process.on('exit', () => rmSync(folder, { recursive: true, force: true }))
const env = { PATH: process.env.PATH ?? '', HOME: folder, GIT_CONFIG_NOSYSTEM: '1' }

const sh = (c: string, cwd = folder) => {
  const p = Bun.spawnSync(['sh', '-c', c], { cwd, env, stdout: 'pipe', stderr: 'pipe' })
  return { codigo: p.exitCode ?? 1, saida: `${p.stdout}${p.stderr}`, estouro: null }
}

function repo(name: string, files: Record<string, string>, remote = '') {
  const dir = join(folder, name)
  mkdirSync(dir, { recursive: true })
  for (const [k, v] of Object.entries(files)) {
    mkdirSync(join(dir, k, '..'), { recursive: true })
    writeFileSync(join(dir, k), v)
  }
  sh(
    `git init -q -b main && git config user.email a@b.c && git config user.name a && git add -A && git commit -qm x${remote ? ` && git remote add origin ${remote}` : ''}`,
    dir,
  )
  return dir
}

const db = new Db()
const p = db.createPerson('c@b.c', 'Ana', 'x')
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
  execucao: { id: 'x-proposta' } as never,
  pasta: folder,
  avisa: () => {},
  partes: [],
  enfileira: () => {},
  comandos: { segundos: 30, maxSaidaKb: 64 },
}
const use = (name: string, a: Record<string, unknown>) =>
  (tool(name) as NonNullable<ReturnType<typeof tool>>).executa(ctx, a).then(String)

const bundle = (scripts: Record<string, string>) => JSON.stringify({ name: 'x', scripts })

describe('the contract is born with the gates the project already has', () => {
  test('propose_contract: base rules, passing scripts as gates, failing ones left out', async () => {
    const dir = repo('js', {
      'package.json': bundle({ lint: 'exit 0', test: 'echo broke; exit 1', dev: 'sleep 100' }),
      'bun.lock': '',
      'src/a.ts': 'const x = y as any\n',
    })
    const r = await use('propose_contract', { pasta: 'js' })
    expect(r).toContain('The project got a broto.json.')
    expect(r).toContain('passing today: lint (bun run lint)')
    expect(r).toContain('test (bun run test, exit 1: ')
    expect(r).toContain('a PR with only broto.json and the ratchet')
    const c = JSON.parse(sh('cat broto.json', dir).saida)
    expect(c.portoes).toEqual([{ nome: 'lint', comando: 'bun run lint', segundos: 300 }])
    expect(c.regras.map((x: { id: string }) => x.id)).toContain('sem-any')
    expect(JSON.parse(sh('cat broto.catraca.json', dir).saida)['sem-any']).toEqual({ 'src/a.ts': 1 })
    const v = await verifyProject(async (c) => sh(c), dir, true)
    expect(v.ok).toBe(true)
    expect(v.portoes.map((x) => x.nome)).toEqual(['lint'])
  })

  test('with a contract, it only adds the scripts that pass and are not gates yet', async () => {
    const dir = repo('existente', {
      'package.json': bundle({ lint: 'exit 0', typecheck: 'exit 0' }),
      'broto.json': JSON.stringify({
        versao: 1,
        portoes: [{ nome: 'lint', comando: 'bun run lint' }],
        regras: [],
      }),
    })
    const r = await use('propose_contract', { pasta: 'existente' })
    expect(r).toContain('typecheck (npm run typecheck)')
    const c = JSON.parse(sh('cat broto.json', dir).saida)
    expect(c.portoes.map((x: { nome: string }) => x.nome)).toEqual(['lint', 'typecheck'])
    expect(await use('propose_contract', { pasta: 'existente' })).toContain('already a gate')
  })

  test('adicionar_regra on a project without a contract also brings the gates', async () => {
    const dir = repo('regra', { Makefile: 'test:\n\ttrue\nlint:\n\tfalse\n', 'src/a.ts': 'antigo(f)\n' })
    const r = await use('adicionar_regra', {
      pasta: 'regra',
      id: 'sem-antigo',
      padrao: 'antigo\\(',
      arquivos: ['src/*.ts'],
      mensagem: 'Use o novo.',
      exemplos: { casa: ['antigo(x)'], naoCasa: ['novo(x)'] },
    })
    expect(r).toContain('passing today: make-test (make test)')
    expect(r).toContain('make-lint (make lint, exit 2')
    expect(JSON.parse(sh('cat broto.json', dir).saida).portoes.map((x: { nome: string }) => x.nome)).toEqual([
      'make-test',
    ])
  })
})

describe('tools that run the scripts of the project', () => {
  for (const name of ['adicionar_regra', 'propose_contract']) {
    const t = tool(name) as NonNullable<ReturnType<typeof tool>>
    test(`${name} marks its result as outside content`, () => {
      expect(t.deFora?.({})).toBe('command output')
    })
    test(`${name} says in the approval that the scripts of the project will run`, () => {
      const title = t.titulo({ id: 'sem-antigo', pasta: 'x'.repeat(200) }, coreTranslator('en').t)
      expect(title).toContain('check scripts')
    })
  }
})

describe('a repository without a contract gets one proposed, once', () => {
  test('verificar_projeto brings it up once; after propose_contract, never again', async () => {
    repo('sem-contrato', { 'src/a.ts': 'ok\n' }, 'git@github.com:Time/Sem.git')
    const first = await use('verificar_projeto', { pasta: 'sem-contrato', portoes: false })
    expect(first).toContain('time/sem has no project contract')
    expect(first).toContain('propose_contract')
    expect(await use('verificar_projeto', { pasta: 'sem-contrato', portoes: false })).not.toContain(
      'no project contract',
    )
    expect(await use('propose_contract', { pasta: 'sem-contrato' })).toContain(
      'The project got a broto.json.',
    )
    expect(db.events(w.id, 5, { tipo: 'contract.proposed', dado: ['repositorio', 'time/sem'] })).toHaveLength(
      1,
    )
  })
})

describe('rule packs by stack', () => {
  test('React: file size on by default, sem-useeffect offered and added only when asked', async () => {
    const dir = repo('react', {
      'package.json': JSON.stringify({ dependencies: { react: '^19.0.0' } }),
      'src/App.tsx': 'useEffect(() => {\n  carrega()\n}, [])\n',
      'src/hooks/useCarrega.ts': 'useEffect(() => {}, [])\n',
    })
    const r = await use('propose_contract', { pasta: 'react' })
    expect(r).toContain('arquivo-grande')
    expect(r).toContain('react (rule sem-useeffect, 1 case(s) today that the ratchet would adopt)')
    expect(r).toContain('packs ["react"]')
    const before = JSON.parse(sh('cat broto.json', dir).saida)
    expect(before.regras.map((x: { id: string }) => x.id)).toContain('arquivo-grande')
    expect(before.regras.map((x: { id: string }) => x.id)).not.toContain('sem-useeffect')
    expect(JSON.parse(sh('cat broto.catraca.json', dir).saida)['sem-useeffect']).toBeUndefined()
    const r2 = await use('propose_contract', { pasta: 'react', packs: ['react'] })
    expect(r2).toContain('Rules added from the packs: sem-useeffect.')
    const after = JSON.parse(sh('cat broto.json', dir).saida)
    expect(after.regras.at(-1).id).toBe('sem-useeffect')
    expect(JSON.parse(sh('cat broto.catraca.json', dir).saida)['sem-useeffect']).toEqual({ 'src/App.tsx': 1 })
    expect((await verifyProject(async (c) => sh(c), dir, false)).ok).toBe(true)
    writeFileSync(join(dir, 'src/Outra.tsx'), 'useEffect(() => {}, [])\n')
    expect((await verifyProject(async (c) => sh(c), dir, false)).ok).toBe(false)
  })

  test('a Go project gets the file size pack and no React offer', async () => {
    repo('go', { 'go.mod': 'module x\n', 'main.go': 'package main\n' })
    const r = await use('propose_contract', { pasta: 'go' })
    expect(r).not.toContain('Optional rule pack')
    expect(r).toContain('arquivo-grande')
    expect(r).toContain('go-vet (go vet ./...')
  })
})
