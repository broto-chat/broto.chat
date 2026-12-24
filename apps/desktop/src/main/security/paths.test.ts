import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, rmSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { allowedFolder } from './paths'

const root = temporaryFolder('broto-caminhos-')
const data = join(root, 'dados')
const records = join(root, 'registros')
mkdirSync(data)
mkdirSync(records)
const allowed = [data, records]
afterAll(() => rmSync(root, { recursive: true, force: true }))

describe('pastaPermitida', () => {
  test('accepts the app folders', () => {
    expect(allowedFolder(data, allowed)).toBe(data)
    expect(allowedFolder(`${records}/`, allowed)).toBe(records)
  })
  test('rejects ../ that leaves the folder', () => {
    expect(allowedFolder(`${data}/../../../../Applications/Calculator.app`, allowed)).toBeNull()
    expect(allowedFolder(`${data}/../registros/../../x`, allowed)).toBeNull()
  })
  test('rejects a sibling folder with the same prefix', () => {
    mkdirSync(`${data}-mal`)
    expect(allowedFolder(`${data}-mal`, allowed)).toBeNull()
  })
  test('rejects a file or subfolder inside the folder', () => {
    expect(allowedFolder(join(data, 'script.command'), allowed)).toBeNull()
  })
  test('rejects a symlink pointing outside', () => {
    const outside = join(root, 'outside')
    mkdirSync(outside)
    const link = join(root, 'link')
    symlinkSync(outside, link)
    expect(allowedFolder(link, allowed)).toBeNull()
  })
  test('rejects values that are not text or have a null byte', () => {
    expect(allowedFolder(undefined, allowed)).toBeNull()
    expect(allowedFolder(42, allowed)).toBeNull()
    expect(allowedFolder('', allowed)).toBeNull()
    expect(allowedFolder(`${data}\0`, allowed)).toBeNull()
  })
})
