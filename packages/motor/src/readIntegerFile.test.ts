import { describe, expect, test } from 'bun:test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/tipos/temporary'
import type { ProjectContractRun } from './projectContract'
import { readIntegerFile } from './readIntegerFile'

const MACHINE_LIMIT = 20_000

const runMachineAAs: ProjectContractRun = async (command) => {
  const p = Bun.spawnSync(['bash', '-c', `set -o pipefail\n${command}`])
  const everything = p.stdout.toString()
  return {
    codigo: p.exitCode ?? 1,
    saida:
      everything.length > MACHINE_LIMIT ? `${everything.slice(0, MACHINE_LIMIT)}\n… (cortado)` : everything,
    estouro: null,
  }
}

describe('leArquivoInteiro', () => {
  test('a broto.json larger than the machine cut arrives whole and with accents', async () => {
    const folder = temporaryFolder('le-inteiro-')
    const rules = Array.from({ length: 600 }, (_, i) => ({
      id: `regra-${i}`,
      mensagem: 'do not comment code ✓',
    }))
    const text = JSON.stringify({ versao: 1, regras: rules }, null, 2)
    expect(text.length).toBeGreaterThan(MACHINE_LIMIT * 2)
    writeFileSync(join(folder, 'broto.json'), text)
    const read = await readIntegerFile(runMachineAAs, `cd '${folder}' && `, 'broto.json')
    expect(read.codigo).toBe(0)
    expect(read.saida).toBe(text)
  })

  test('a file that does not exist returns an error code and nothing read', async () => {
    const folder = temporaryFolder('le-inteiro-')
    const read = await readIntegerFile(runMachineAAs, `cd '${folder}' && `, 'broto.json')
    expect(read.codigo).not.toBe(0)
    expect(read.saida).toBe('')
  })
})
