import { describe, expect, test } from 'bun:test'
import { pareceTexto, resumoDeArquivo, resumoEstragado } from './arquivos'

const bytes = (t: string) => new TextEncoder().encode(t)
// começos reais: cabeçalho EBML de um webm e o de um zip
const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81, 0x01])
const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x08, 0x00, 0x8f, 0x5d])

describe('file on the card', () => {
  test('text is text, with accents and emoji', () => {
    expect(pareceTexto(bytes('Relatório da semana: tudo certo 🎉\nlinha 2'))).toBe(true)
    expect(resumoDeArquivo('md', bytes('# Relatório\n\nTudo   certo'), 20)).toBe('# Relatório Tudo certo')
  })

  test('video and zip become the size, never bytes', () => {
    expect(pareceTexto(WEBM)).toBe(false)
    expect(pareceTexto(ZIP)).toBe(false)
    expect(resumoDeArquivo('webm', WEBM, 3_400_000)).toBe('3,2 MB')
    expect(resumoDeArquivo('zip', ZIP, 52_000)).toBe('51 KB')
    // sem extensão conhecida, o conteúdo decide
    expect(resumoDeArquivo('dat', ZIP, 900)).toBe('900 B')
    // extensão de binário vence mesmo se o começo parecer texto
    expect(resumoDeArquivo('pdf', bytes('%PDF-1.7'), 2048)).toBe('2 KB')
  })

  test('a spoiled old summary is recognized', () => {
    expect(resumoEstragado('Eߣ�B��B��webm')).toBe(true)
    expect(resumoEstragado('PK\u0003\u0004saida/01.png')).toBe(true)
    expect(resumoEstragado('Relatório da semana · 3 páginas')).toBe(false)
  })
})
