import { describe, expect, test } from 'bun:test'
import type { ProjectContractRun } from './projectContract'
import { gateCandidates, proposeGates, textGates } from './projectGates'

const files = (o: Record<string, string>) => new Map(Object.entries(o))

const scripts = (s: Record<string, string>) => JSON.stringify({ scripts: s })

describe('gate candidates from the project itself', () => {
  test('package.json scripts run with the runner of the lockfile', () => {
    const pkg = scripts({ lint: 'biome check .', typecheck: 'tsc', test: 'vitest', dev: 'vite' })
    expect(gateCandidates(files({ 'package.json': pkg, 'bun.lock': '' }))).toEqual([
      { nome: 'lint', comando: 'bun run lint', segundos: 300 },
      { nome: 'typecheck', comando: 'bun run typecheck', segundos: 600 },
      { nome: 'test', comando: 'bun run test', segundos: 900 },
    ])
    expect(gateCandidates(files({ 'package.json': pkg, 'pnpm-lock.yaml': '' }))[0]?.comando).toBe(
      'pnpm run lint',
    )
    expect(gateCandidates(files({ 'package.json': pkg, 'yarn.lock': '' }))[0]?.comando).toBe('yarn run lint')
    expect(gateCandidates(files({ 'package.json': pkg }))[0]?.comando).toBe('npm run lint')
  })

  test('tsc and check scripts count; watchers and the npm placeholder do not', () => {
    const pkg = scripts({
      tsc: 'tsc --noEmit',
      check: 'svelte-check',
      test: 'echo "Error: no test specified" && exit 1',
      lint: 'eslint . --watch',
    })
    expect(gateCandidates(files({ 'package.json': pkg })).map((g) => g.comando)).toEqual([
      'npm run tsc',
      'npm run check',
    ])
    expect(gateCandidates(files({ 'package.json': '{not json' }))).toEqual([])
  })

  test('python, go, rust and Makefile', () => {
    const py = '[tool.ruff]\nline-length = 100\n[tool.pytest.ini_options]\n'
    expect(gateCandidates(files({ 'pyproject.toml': py, 'uv.lock': '' })).map((g) => g.comando)).toEqual([
      'uv run ruff check .',
      'uv run pytest',
    ])
    expect(gateCandidates(files({ 'pyproject.toml': py, 'poetry.lock': '' }))[1]?.comando).toBe(
      'poetry run pytest',
    )
    expect(gateCandidates(files({ 'pyproject.toml': '[project]\nname = "x"\n' }))).toEqual([])
    expect(gateCandidates(files({ 'go.mod': '' })).map((g) => g.nome)).toEqual(['go-vet', 'go-test'])
    expect(gateCandidates(files({ 'Cargo.toml': '' })).map((g) => g.comando)).toEqual([
      'cargo clippy',
      'cargo test',
    ])
    expect(
      gateCandidates(files({ Makefile: 'build:\n\tgo build\ntest: build\n\tgo test\nlint:\n\tx\n' })).map(
        (g) => g.nome,
      ),
    ).toEqual(['make-lint', 'make-test'])
  })
})

describe('only what passes today becomes a gate', () => {
  const fake = (results: Record<string, { codigo: number; saida?: string; estouro?: 'tempo' }>) => {
    const ran: { comando: string; segundos?: number }[] = []
    const execute: ProjectContractRun = async (command, seconds) => {
      ran.push({ comando: command, segundos: seconds })
      if (command.includes('@@broto-file'))
        return {
          codigo: 0,
          saida: `@@broto-file package.json\n${scripts({ lint: 'x', test: 'y', typecheck: 'z' })}\n@@broto-file bun.lock\n@@broto-file go.mod\n`,
          estouro: null,
        }
      const hit = Object.entries(results).find(([k]) => command.endsWith(k))
      const r = hit?.[1] ?? { codigo: 0 }
      return { codigo: r.codigo, saida: r.saida ?? '', estouro: r.estouro ?? null }
    }
    return { rodar: execute, ran }
  }

  test('runs each candidate in the copy, with its time limit, and keeps the passing ones', async () => {
    const { rodar, ran } = fake({
      'bun run typecheck': { codigo: 2, saida: 'src/a.ts(3,1): error TS2304\nFound 1 error.' },
      'go test ./...': { codigo: 124, estouro: 'tempo' },
    })
    const p = await proposeGates(rodar, '/repo')
    expect(p.passing.map((g) => g.nome)).toEqual(['lint', 'test', 'go-vet'])
    expect(p.failing.map((f) => [f.gate.nome, f.reason])).toEqual([
      ['typecheck', 'exit 2: src/a.ts(3,1): error TS2304 | Found 1 error.'],
      ['go-test', 'took longer than 900 s'],
    ])
    expect(ran.find((r) => r.comando === "cd '/repo' && bun run test")?.segundos).toBe(900)
    const t = textGates(p)
    expect(t).toContain('passing today: lint (bun run lint), test (bun run test), go-vet (go vet ./...)')
    expect(t).toContain('Left out because they do not pass today: typecheck (bun run typecheck, exit 2')
  })

  test('a gate the contract already has is not proposed again', async () => {
    const { rodar, ran } = fake({})
    const p = await proposeGates(rodar, '/repo', [
      { nome: 'lint', comando: 'bun run lint' },
      { nome: 'tests', comando: 'bun run test' },
    ])
    expect(p.passing.map((g) => g.nome)).toEqual(['typecheck', 'go-vet', 'go-test'])
    expect(ran.some((r) => r.comando.endsWith('bun run lint'))).toBe(false)
  })

  test('a project without check scripts gets no gate', () => {
    expect(textGates({ passing: [], failing: [] })).toContain('no gate')
  })
})
