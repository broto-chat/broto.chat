import { expect, test } from 'bun:test'
import { mkdirSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import {
  apagaCopiasAntigas,
  listaCopias,
  nomeDaCopia,
  ocupacao,
  pastaDasCopias,
  tamanhoDaPasta,
} from './copiasDoServidor'

test('the backup name is the same as the night timer, in UTC', () => {
  expect(nomeDaCopia(Date.UTC(2026, 11, 17, 3, 4, 5))).toBe('broto-2026-12-17_03-04-05.db')
})

test('lists only the backups, newest first; deleting the old ones keeps the newest', () => {
  const dados = pastaTemporaria('broto-copias-')
  const pasta = pastaDasCopias(dados)
  mkdirSync(pasta)
  for (let i = 1; i <= 4; i++) {
    const f = join(pasta, nomeDaCopia(Date.UTC(2026, 11, i)))
    writeFileSync(f, 'x'.repeat(i * 10))
    utimesSync(f, new Date(Date.UTC(2026, 11, i)), new Date(Date.UTC(2026, 11, i)))
  }
  // outro arquivo na pasta não é cópia: fica
  writeFileSync(join(pasta, 'leia-me.txt'), 'oi')
  expect(listaCopias(pasta).map((c) => c.bytes)).toEqual([40, 30, 20, 10])
  expect(ocupacao(dados).copiasAntigas).toBe(30)
  expect(apagaCopiasAntigas(pasta, 2)).toEqual({ apagadas: 2, bytes: 30 })
  expect(listaCopias(pasta).map((c) => c.bytes)).toEqual([40, 30])
  // nunca apaga a última, nem pedindo para manter nenhuma
  apagaCopiasAntigas(pasta, 0)
  expect(listaCopias(pasta)).toHaveLength(1)
})

test('usage separates database, backups, files and the rest', () => {
  const dados = pastaTemporaria('broto-ocupa-')
  writeFileSync(join(dados, 'broto.db'), 'b'.repeat(100))
  mkdirSync(join(dados, 'anexos', 'w1'), { recursive: true })
  writeFileSync(join(dados, 'anexos', 'w1', 'a.pdf'), 'a'.repeat(500))
  writeFileSync(join(dados, 'segredo'), 's'.repeat(7))
  const o = ocupacao(dados)
  expect(o.partes[0]).toEqual({ id: 'arquivos', nome: 'Conversation files', bytes: 500 })
  expect(o.partes.find((p) => p.id === 'banco')?.bytes).toBe(100)
  expect(o.partes.find((p) => p.id === 'outros')?.bytes).toBe(7)
  expect(o.completo).toBe(true)
})

test('folder size does not follow a shortcut outside it', () => {
  const fora = pastaTemporaria('broto-fora-')
  writeFileSync(join(fora, 'grande'), 'g'.repeat(1000))
  const dados = pastaTemporaria('broto-atalho-')
  writeFileSync(join(dados, 'a'), 'a'.repeat(10))
  symlinkSync(fora, join(dados, 'atalho-pasta'))
  symlinkSync(join(fora, 'grande'), join(dados, 'atalho-arquivo'))
  expect(tamanhoDaPasta(dados)).toEqual({ bytes: 10, completo: true })
})

test('huge folder: stops at the limit and says the count did not finish', () => {
  const dados = pastaTemporaria('broto-enorme-')
  for (let i = 0; i < 5; i++) writeFileSync(join(dados, `f${i}`), 'x')
  expect(tamanhoDaPasta(dados, 3)).toEqual({ bytes: 3, completo: false })
})
