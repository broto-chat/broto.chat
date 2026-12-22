import { describe, expect, test } from 'bun:test'
import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { ferramenta } from './ferramentas'

const pasta = pastaTemporaria('broto-copias-')
process.on('exit', () => rmSync(pasta, { recursive: true, force: true }))
const env = { PATH: process.env.PATH ?? '', HOME: pasta, GIT_CONFIG_NOSYSTEM: '1' }
const sh = (c: string, cwd = pasta) => {
  const p = Bun.spawnSync(['sh', '-c', c], { cwd, env, stdout: 'pipe', stderr: 'pipe' })
  return `${p.stdout}${p.stderr}`
}

sh(
  'git init -q --bare -b main remoto.git && git clone -q remoto.git base && cd base && git config user.email a@b.c && git config user.name a && echo oi > a && git add -A && git commit -qm x && git push -q origin main && git remote set-head origin main',
)

const db = new Banco()
const p = db.criaPessoa('c@b.c', 'Ana', 'x')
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
const ctxDe = (execucao: string) => ({
  db,
  agente,
  execucao: { id: execucao } as never,
  pasta,
  avisa: () => {},
  partes: [],
  enfileira: () => {},
  comandos: { segundos: 60, maxSaidaKb: 64 },
})
const usa = (nome: string, execucao: string, a: Record<string, unknown>) =>
  (ferramenta(nome) as NonNullable<ReturnType<typeof ferramenta>>).executa(ctxDe(execucao), a)

describe('uma cópia por trabalho', () => {
  test('dois trabalhos no mesmo repositório ganham pastas e ramos separados', async () => {
    const r1 = String(await usa('preparar_copia', 'aaaaaaaa1', { repositorio: 'base', ramo: 'feat/um' }))
    const r2 = String(await usa('preparar_copia', 'bbbbbbbb2', { repositorio: 'base', ramo: 'feat/dois' }))
    expect(r1).toContain('trabalhos/aaaaaaaa-feat-um')
    expect(r2).toContain('trabalhos/bbbbbbbb-feat-dois')
    writeFileSync(join(pasta, 'trabalhos/aaaaaaaa-feat-um/a'), 'mudou')
    expect(sh('cat trabalhos/bbbbbbbb-feat-dois/a')).toBe('oi\n')
    expect(sh('git -C trabalhos/bbbbbbbb-feat-dois rev-parse --abbrev-ref HEAD').trim()).toBe('feat/dois')
  })

  test('não remove cópia com trabalho não salvo; remove depois do push', async () => {
    const pasta1 = 'trabalhos/aaaaaaaa-feat-um'
    expect(String(await usa('remover_copia', 'x', { pasta: pasta1 }))).toContain('unsaved work')
    sh(
      `cd ${pasta1} && git config user.email a@b.c && git config user.name a && git commit -qam m && git push -q -u origin feat/um`,
    )
    expect(String(await usa('remover_copia', 'x', { pasta: pasta1 }))).toContain('removed')
    expect(existsSync(join(pasta, pasta1))).toBe(false)
  })

  test('recusa ramo esquisito e pasta fora de trabalhos/', async () => {
    await expect(usa('preparar_copia', 'c', { repositorio: 'base', ramo: '--force' })).rejects.toThrow(
      'branch',
    )
    await expect(usa('remover_copia', 'c', { pasta: 'base' })).rejects.toThrow('trabalhos/')
    for (const ruim of [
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
      await expect(usa('remover_copia', 'c', { pasta: ruim })).rejects.toThrow('trabalhos/')
    expect(existsSync(join(pasta, 'base'))).toBe(true)
  })
})
