import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Glob } from 'bun'
import { notasDesde } from '../notasVersao'
import { ptBR } from './index'

const raiz = join(import.meta.dir, '..')

const usadas = () => {
  const achadas = new Map<string, string>()
  const padrao =
    /(?:new (?:ErroPedido|ErroLigar|Erro)\(\s*\d+,\s*|new (?:Falha|AgendaDesligada)\(\s*|\btr\(\s*c,\s*)'((?:[^'\\]|\\.)*)'/g
  for (const arquivo of new Glob('**/*.ts').scanSync(raiz)) {
    if (arquivo.endsWith('.test.ts')) continue
    const fonte = readFileSync(join(raiz, arquivo), 'utf8')
    for (const m of fonte.matchAll(padrao))
      achadas.set(m[1]?.replace(/\\'/g, "'").replace(/\\n/g, '\n') ?? '', arquivo)
  }
  return achadas
}

const campos = (texto: string) => [...texto.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

describe('catálogo de mensagens do servidor', () => {
  test('todo texto que chega à pessoa tem versão em pt-BR', () => {
    const faltam = [...usadas()]
      .filter(([texto]) => !(texto in ptBR))
      .map(([texto, arquivo]) => `${arquivo}: ${texto}`)
    expect(faltam).toEqual([])
  })

  test('toda nota de versão tem versão em pt-BR', () => {
    const notas = notasDesde('0.0.0', '99.0.0').versoes.flatMap((v) => v.notas)
    expect(notas.length).toBeGreaterThan(0)
    expect(notas.filter((n) => !(n in ptBR))).toEqual([])
  })

  test('a versão em pt-BR usa os mesmos campos do texto em inglês', () => {
    const diferentes = Object.entries(ptBR).filter(([en, pt]) => campos(en).join() !== campos(pt).join())
    expect(diferentes).toEqual([])
  })

  test('as chaves são em inglês', () => {
    const acentuadas = Object.keys(ptBR).filter((k) => /[áàâãéêíóôõúçÁÉÍÓÚÇ]/.test(k))
    expect(acentuadas).toEqual([])
  })
})
