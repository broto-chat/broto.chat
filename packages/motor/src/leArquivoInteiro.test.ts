import { describe, expect, test } from 'bun:test'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Rodar } from './contratoProjeto'
import { leArquivoInteiro } from './leArquivoInteiro'

const LIMITE_DA_MAQUINA = 20_000

const rodarComoAMaquina: Rodar = async (comando) => {
  const p = Bun.spawnSync(['bash', '-c', `set -o pipefail\n${comando}`])
  const tudo = p.stdout.toString()
  return {
    codigo: p.exitCode ?? 1,
    saida: tudo.length > LIMITE_DA_MAQUINA ? `${tudo.slice(0, LIMITE_DA_MAQUINA)}\n… (cortado)` : tudo,
    estouro: null,
  }
}

describe('leArquivoInteiro', () => {
  test('um broto.json maior que o corte da máquina chega inteiro e com acentos', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'le-inteiro-'))
    const regras = Array.from({ length: 600 }, (_, i) => ({
      id: `regra-${i}`,
      mensagem: 'não comente código ✓',
    }))
    const texto = JSON.stringify({ versao: 1, regras }, null, 2)
    expect(texto.length).toBeGreaterThan(LIMITE_DA_MAQUINA * 2)
    writeFileSync(join(pasta, 'broto.json'), texto)
    const lido = await leArquivoInteiro(rodarComoAMaquina, `cd '${pasta}' && `, 'broto.json')
    expect(lido.codigo).toBe(0)
    expect(lido.saida).toBe(texto)
  })

  test('arquivo que não existe devolve código de erro e nada lido', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'le-inteiro-'))
    const lido = await leArquivoInteiro(rodarComoAMaquina, `cd '${pasta}' && `, 'broto.json')
    expect(lido.codigo).not.toBe(0)
    expect(lido.saida).toBe('')
  })
})
