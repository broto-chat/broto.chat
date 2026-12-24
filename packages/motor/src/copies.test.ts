import { describe, expect, test } from 'bun:test'
import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/tipos/temporary'
import { tool } from './tools'

const folder = temporaryFolder('broto-copias-')
process.on('exit', () => rmSync(folder, { recursive: true, force: true }))
const env = { PATH: process.env.PATH ?? '', HOME: folder, GIT_CONFIG_NOSYSTEM: '1' }
const sh = (c: string, cwd = folder) => {
  const p = Bun.spawnSync(['sh', '-c', c], { cwd, env, stdout: 'pipe', stderr: 'pipe' })
  return `${p.stdout}${p.stderr}`
}

sh(
  'git init -q --bare -b main remoto.git && git clone -q remoto.git base && cd base && git config user.email a@b.c && git config user.name a && echo oi > a && git add -A && git commit -qm x && git push -q origin main && git remote set-head origin main',
)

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
const ctxOf = (getRun: string) => ({
  db,
  agente: agent,
  execucao: { id: getRun } as never,
  pasta: folder,
  avisa: () => {},
  partes: [],
  enfileira: () => {},
  comandos: { segundos: 60, maxSaidaKb: 64 },
})
const use = (name: string, getRun: string, a: Record<string, unknown>) =>
  (tool(name) as NonNullable<ReturnType<typeof tool>>).executa(ctxOf(getRun), a)

describe('one copy per job', () => {
  test('two jobs in the same repository get separate folders and branches', async () => {
    const r1 = String(await use('preparar_copia', 'aaaaaaaa1', { repositorio: 'base', ramo: 'feat/um' }))
    const r2 = String(await use('preparar_copia', 'bbbbbbbb2', { repositorio: 'base', ramo: 'feat/dois' }))
    expect(r1).toContain('trabalhos/aaaaaaaa-feat-um')
    expect(r2).toContain('trabalhos/bbbbbbbb-feat-dois')
    writeFileSync(join(folder, 'trabalhos/aaaaaaaa-feat-um/a'), 'mudou')
    expect(sh('cat trabalhos/bbbbbbbb-feat-dois/a')).toBe('oi\n')
    expect(sh('git -C trabalhos/bbbbbbbb-feat-dois rev-parse --abbrev-ref HEAD').trim()).toBe('feat/dois')
  })

  test('does not remove a copy with unsaved work; removes after the push', async () => {
    const folder1 = 'trabalhos/aaaaaaaa-feat-um'
    expect(String(await use('remover_copia', 'x', { pasta: folder1 }))).toContain('unsaved work')
    sh(
      `cd ${folder1} && git config user.email a@b.c && git config user.name a && git commit -qam m && git push -q -u origin feat/um`,
    )
    expect(String(await use('remover_copia', 'x', { pasta: folder1 }))).toContain('removed')
    expect(existsSync(join(folder, folder1))).toBe(false)
  })

  test('recusa ramo esquisito e pasta fora de trabalhos/', async () => {
    await expect(use('preparar_copia', 'c', { repositorio: 'base', ramo: '--force' })).rejects.toThrow(
      'branch',
    )
    await expect(use('remover_copia', 'c', { pasta: 'base' })).rejects.toThrow('trabalhos/')
    for (const bad of [
      'trabalhos/../base',
      'trabalhos/a/../../base',
      'trabalhos/..',
      'trabalhos/',
      'trabalhos//x',
      'trabalhos/a/b',
      'trabalhos/a b',
      'trabalhos/x;ls',
      '/trabalhos/x',
    ])
      await expect(use('remover_copia', 'c', { pasta: bad })).rejects.toThrow('trabalhos/')
    expect(existsSync(join(folder, 'base'))).toBe(true)
  })
})
