import { describe, expect, test } from 'bun:test'
import type { ProjectContract } from './contract'
import { buildLoop, isRevert, LOOP_WEEKS } from './projectLoop'

const DAY = 86_400_000
const now = 100 * DAY
const contract = (level: 0 | 1 | 2 | 3, rules = 3): ProjectContract =>
  ({
    versao: 1,
    portoes: [{ nome: 'testes', comando: 'bun test' }],
    regras: Array.from({ length: rules }, (_, i) => ({
      id: `r${i}`,
      padrao: 'x',
      arquivos: ['**/*.ts'],
      mensagem: 'm',
    })),
    confianca: { nivel: level },
  }) as ProjectContract
const commits = (n: number, behindDays: number, title = 'feat: algo') =>
  Array.from({ length: n }, () => ({ em: now - behindDays * DAY, titulo: title }))

describe('project loop', () => {
  test('revert by title', () => {
    expect(isRevert('Revert "feat: x"')).toBe(true)
    expect(isRevert('reverte a tela')).toBe(true)
    expect(isRevert('feat: reverter cor')).toBe(false)
  })

  test('weeks from oldest to newest and the 30-day window', () => {
    const l = buildLoop({
      repositorio: 'time/app',
      principal: 'main',
      contrato: contract(2),
      commits: [...commits(4, 1), ...commits(1, 2, 'Revert "x"'), ...commits(6, 40), ...commits(2, 70)],
      verificacoes: [true, true, true, true, true, false],
      agora: now,
    })
    expect(l.semanas).toHaveLength(LOOP_WEEKS)
    expect(l.semanas.at(-1)).toMatchObject({ entregas: 5, reversoes: 1 })
    expect(l.semanas.reduce((s, x) => s + x.entregas, 0)).toBe(11)
    expect(l.entregas).toBe(5)
    expect(l.reversoes).toBe(1)
    expect(l.verificacoes).toEqual({ feitas: 6, passaram: 5 })
    expect(l.podeJuntar).toBe(false)
    expect(l.falta.join(' ')).toContain('deliveries')
  })

  test('a loop proven at level 2 can merge; at level 1 the person raises the level', () => {
    const base = {
      repositorio: 'time/app',
      principal: 'main',
      commits: commits(20, 3),
      verificacoes: [true, true, true, true, true],
      agora: now,
    }
    const two = buildLoop({ ...base, contrato: contract(2) })
    expect(two.podeJuntar).toBe(true)
    expect(two.falta).toEqual([])
    const um = buildLoop({ ...base, contrato: contract(1) })
    expect(um.podeJuntar).toBe(false)
    expect(um.proximoPasso).toContain('confianca.nivel')
  })

  test('the next step follows the order: contract, gates, rules, verification', () => {
    const base = { repositorio: 'a/b', principal: 'main', commits: [], verificacoes: [], agora: now }
    expect(buildLoop({ ...base, contrato: null }).proximoPasso).toContain('broto.json')
    expect(buildLoop({ ...base, contrato: { versao: 1, portoes: [], regras: [] } }).proximoPasso).toContain(
      'gates',
    )
    expect(buildLoop({ ...base, contrato: contract(0, 0) }).proximoPasso).toContain('Turn into project rule')
    expect(buildLoop({ ...base, contrato: contract(0) }).proximoPasso).toContain('verificar_projeto')
  })
})
