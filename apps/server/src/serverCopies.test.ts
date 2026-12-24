import { expect, test } from 'bun:test'
import { mkdirSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { copyFolder, copyList, copyName, deleteOldCopies, folderSize, occupancy } from './serverCopies'

test('the backup name is the same as the night timer, in UTC', () => {
  expect(copyName(Date.UTC(2026, 11, 17, 3, 4, 5))).toBe('broto-2026-12-17_03-04-05.db')
})

test('lists only the backups, newest first; deleting the old ones keeps the newest', () => {
  const data = temporaryFolder('broto-copias-')
  const folder = copyFolder(data)
  mkdirSync(folder)
  for (let i = 1; i <= 4; i++) {
    const f = join(folder, copyName(Date.UTC(2026, 11, i)))
    writeFileSync(f, 'x'.repeat(i * 10))
    utimesSync(f, new Date(Date.UTC(2026, 11, i)), new Date(Date.UTC(2026, 11, i)))
  }
  // outro arquivo na pasta não é cópia: fica
  writeFileSync(join(folder, 'leia-me.txt'), 'oi')
  expect(copyList(folder).map((c) => c.bytes)).toEqual([40, 30, 20, 10])
  expect(occupancy(data).copiasAntigas).toBe(30)
  expect(deleteOldCopies(folder, 2)).toEqual({ apagadas: 2, bytes: 30 })
  expect(copyList(folder).map((c) => c.bytes)).toEqual([40, 30])
  // nunca apaga a última, nem pedindo para manter nenhuma
  deleteOldCopies(folder, 0)
  expect(copyList(folder)).toHaveLength(1)
})

test('usage separates database, backups, files and the rest', () => {
  const data = temporaryFolder('broto-ocupa-')
  writeFileSync(join(data, 'broto.db'), 'b'.repeat(100))
  mkdirSync(join(data, 'anexos', 'w1'), { recursive: true })
  writeFileSync(join(data, 'anexos', 'w1', 'a.pdf'), 'a'.repeat(500))
  writeFileSync(join(data, 'segredo'), 's'.repeat(7))
  const o = occupancy(data)
  expect(o.partes[0]).toEqual({ id: 'arquivos', nome: 'Conversation files', bytes: 500 })
  expect(o.partes.find((p) => p.id === 'banco')?.bytes).toBe(100)
  expect(o.partes.find((p) => p.id === 'outros')?.bytes).toBe(7)
  expect(o.completo).toBe(true)
})

test('folder size does not follow a shortcut outside it', () => {
  const outside = temporaryFolder('broto-fora-')
  writeFileSync(join(outside, 'grande'), 'g'.repeat(1000))
  const data = temporaryFolder('broto-atalho-')
  writeFileSync(join(data, 'a'), 'a'.repeat(10))
  symlinkSync(outside, join(data, 'atalho-pasta'))
  symlinkSync(join(outside, 'grande'), join(data, 'atalho-arquivo'))
  expect(folderSize(data)).toEqual({ bytes: 10, completo: true })
})

test('huge folder: stops at the limit and says the count did not finish', () => {
  const data = temporaryFolder('broto-enorme-')
  for (let i = 0; i < 5; i++) writeFileSync(join(data, `f${i}`), 'x')
  expect(folderSize(data, 3)).toEqual({ bytes: 3, completo: false })
})
