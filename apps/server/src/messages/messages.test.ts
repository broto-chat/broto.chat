import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Glob } from 'bun'
import { notesSince } from '../versionNotes'
import { ptBR } from './index'

const root = join(import.meta.dir, '..')

const used = () => {
  const found = new Map<string, string>()
  const defaultValue =
    /(?:new (?:ErroPedido|ErrorEnable|Erro)\(\s*\d+,\s*|new (?:Falha|CalendarDisabled)\(\s*|\btr\(\s*c,\s*)'((?:[^'\\]|\\.)*)'/g
  for (const file of new Glob('**/*.ts').scanSync(root)) {
    if (file.endsWith('.test.ts')) continue
    const source = readFileSync(join(root, file), 'utf8')
    for (const m of source.matchAll(defaultValue))
      found.set(m[1]?.replace(/\\'/g, "'").replace(/\\n/g, '\n') ?? '', file)
  }
  return found
}

const fields = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

describe('server message catalog', () => {
  test('every text that reaches the person has a pt-BR version', () => {
    const miss = [...used()].filter(([text]) => !(text in ptBR)).map(([text, file]) => `${file}: ${text}`)
    expect(miss).toEqual([])
  })

  test('every release note has a pt-BR version', () => {
    const notes = notesSince('0.0.0', '99.0.0').versoes.flatMap((v) => v.notas)
    expect(notes.length).toBeGreaterThan(0)
    expect(notes.filter((n) => !(n in ptBR))).toEqual([])
  })

  test('the pt-BR version uses the same fields as the English text', () => {
    const different = Object.entries(ptBR).filter(([en, pt]) => fields(en).join() !== fields(pt).join())
    expect(different).toEqual([])
  })

  test('the keys are in English', () => {
    const acentuadas = Object.keys(ptBR).filter((k) => /[áàâãéêíóôõúçÁÉÍÓÚÇ]/.test(k))
    expect(acentuadas).toEqual([])
  })
})
