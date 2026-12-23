import { describe, expect, test } from 'bun:test'
import type { ContratoProjeto } from './contrato'
import { ehReversao, montaLaco, SEMANAS_DO_LACO } from './lacoProjeto'

const DIA = 86_400_000
const agora = 100 * DIA
const contrato = (nivel: 0 | 1 | 2 | 3, regras = 3): ContratoProjeto =>
  ({
    versao: 1,
    portoes: [{ nome: 'testes', comando: 'bun test' }],
    regras: Array.from({ length: regras }, (_, i) => ({
      id: `r${i}`,
      padrao: 'x',
      arquivos: ['**/*.ts'],
      mensagem: 'm',
    })),
    confianca: { nivel },
  }) as ContratoProjeto
const commits = (n: number, diasAtras: number, titulo = 'feat: algo') =>
  Array.from({ length: n }, () => ({ em: agora - diasAtras * DIA, titulo }))

describe('laço do projeto', () => {
  test('reversão pelo título', () => {
    expect(ehReversao('Revert "feat: x"')).toBe(true)
    expect(ehReversao('reverte a tela')).toBe(true)
    expect(ehReversao('feat: reverter cor')).toBe(false)
  })

  test('semanas do mais antigo ao mais novo e a janela de 30 dias', () => {
    const l = montaLaco({
      repositorio: 'time/app',
      principal: 'main',
      contrato: contrato(2),
      commits: [...commits(4, 1), ...commits(1, 2, 'Revert "x"'), ...commits(6, 40), ...commits(2, 70)],
      verificacoes: [true, true, true, true, true, false],
      agora,
    })
    expect(l.semanas).toHaveLength(SEMANAS_DO_LACO)
    expect(l.semanas.at(-1)).toMatchObject({ entregas: 5, reversoes: 1 })
    expect(l.semanas.reduce((s, x) => s + x.entregas, 0)).toBe(11)
    expect(l.entregas).toBe(5)
    expect(l.reversoes).toBe(1)
    expect(l.verificacoes).toEqual({ feitas: 6, passaram: 5 })
    expect(l.podeJuntar).toBe(false)
    expect(l.falta.join(' ')).toContain('deliveries')
  })

  test('laço provado no nível 2 pode juntar; no nível 1 a pessoa sobe o nível', () => {
    const base = {
      repositorio: 'time/app',
      principal: 'main',
      commits: commits(20, 3),
      verificacoes: [true, true, true, true, true],
      agora,
    }
    const dois = montaLaco({ ...base, contrato: contrato(2) })
    expect(dois.podeJuntar).toBe(true)
    expect(dois.falta).toEqual([])
    const um = montaLaco({ ...base, contrato: contrato(1) })
    expect(um.podeJuntar).toBe(false)
    expect(um.proximoPasso).toContain('confianca.nivel')
  })

  test('o próximo passo segue a ordem: contrato, portões, regras, verificação', () => {
    const base = { repositorio: 'a/b', principal: 'main', commits: [], verificacoes: [], agora }
    expect(montaLaco({ ...base, contrato: null }).proximoPasso).toContain('broto.json')
    expect(montaLaco({ ...base, contrato: { versao: 1, portoes: [], regras: [] } }).proximoPasso).toContain(
      'gates',
    )
    expect(montaLaco({ ...base, contrato: contrato(0, 0) }).proximoPasso).toContain('Turn into project rule')
    expect(montaLaco({ ...base, contrato: contrato(0) }).proximoPasso).toContain('verificar_projeto')
  })
})
