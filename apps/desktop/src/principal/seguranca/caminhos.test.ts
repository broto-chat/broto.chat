import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, rmSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { pastaPermitida } from './caminhos'

const raiz = pastaTemporaria('broto-caminhos-')
const dados = join(raiz, 'dados')
const registros = join(raiz, 'registros')
mkdirSync(dados)
mkdirSync(registros)
const permitidas = [dados, registros]
afterAll(() => rmSync(raiz, { recursive: true, force: true }))

describe('pastaPermitida', () => {
  test('accepts the app folders', () => {
    expect(pastaPermitida(dados, permitidas)).toBe(dados)
    expect(pastaPermitida(`${registros}/`, permitidas)).toBe(registros)
  })
  test('rejects ../ that leaves the folder', () => {
    expect(pastaPermitida(`${dados}/../../../../Applications/Calculator.app`, permitidas)).toBeNull()
    expect(pastaPermitida(`${dados}/../registros/../../x`, permitidas)).toBeNull()
  })
  test('rejects a sibling folder with the same prefix', () => {
    mkdirSync(`${dados}-mal`)
    expect(pastaPermitida(`${dados}-mal`, permitidas)).toBeNull()
  })
  test('rejects a file or subfolder inside the folder', () => {
    expect(pastaPermitida(join(dados, 'script.command'), permitidas)).toBeNull()
  })
  test('rejects a symlink pointing outside', () => {
    const fora = join(raiz, 'outside')
    mkdirSync(fora)
    const link = join(raiz, 'link')
    symlinkSync(fora, link)
    expect(pastaPermitida(link, permitidas)).toBeNull()
  })
  test('rejects values that are not text or have a null byte', () => {
    expect(pastaPermitida(undefined, permitidas)).toBeNull()
    expect(pastaPermitida(42, permitidas)).toBeNull()
    expect(pastaPermitida('', permitidas)).toBeNull()
    expect(pastaPermitida(`${dados}\0`, permitidas)).toBeNull()
  })
})
