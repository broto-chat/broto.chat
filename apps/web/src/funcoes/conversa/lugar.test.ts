import { describe, expect, test } from 'bun:test'
import type { Mensagem } from '@broto/tipos'
import {
  anuncio,
  chegadasNaRecarga,
  decideRolagem,
  marcou,
  primeiraNova,
  quemFalou,
  resumoChegadas,
  rotuloBotao,
} from './lugar'

const msg = (id: string, autorId: string, texto = 'hi', autorTipo: Mensagem['autorTipo'] = 'agente') =>
  ({
    id,
    conversaId: 'c',
    threadId: null,
    autorTipo,
    autorId,
    texto,
    partes: [],
    execucaoId: null,
    criadoEm: 0,
  }) as Mensagem

describe('"New" line', () => {
  const lista = [
    msg('1', 'eu', 'asks', 'pessoa'),
    msg('2', 'davi'),
    msg('3', 'eu', 'ok', 'pessoa'),
    msg('4', 'paula'),
  ]
  test('sits before the first unseen, skipping mine', () => {
    expect(primeiraNova(lista, 1, 'eu')).toBe('4')
    expect(primeiraNova(lista, 2, 'eu')).toBe('2')
  })
  test('no new or never-read conversation: no line', () => {
    expect(primeiraNova(lista, 0, 'eu')).toBeNull()
    expect(primeiraNova([msg('a', 'davi'), msg('b', 'davi')], 2, 'eu')).toBeNull()
    expect(primeiraNova(lista, 9, 'eu')).toBeNull()
  })
})

describe('jump to end button', () => {
  test('who spoke: up to two names, then "and N more"', () => {
    expect(quemFalou(['Davi'])).toBe('Davi')
    expect(quemFalou(['Davi', 'Paula', 'Davi'])).toBe('Davi and Paula')
    expect(quemFalou(['Davi', 'Paula', 'Tiago'])).toBe('Davi and 2 more')
  })
  test('mention by first name or full name', () => {
    expect(marcou(msg('1', 'davi', 'olha isso @enrick'), 'Enrick Souza')).toBe(true)
    expect(marcou(msg('1', 'davi', '@EnrickSouza veja'), 'Enrick Souza')).toBe(true)
    expect(marcou(msg('1', 'davi', '@paula veja'), 'Enrick Souza')).toBe(false)
  })
  test('counter and label for the screen reader', () => {
    const nome = (m: Mensagem) => (m.autorId === 'davi' ? 'Davi' : 'Paula')
    const c = resumoChegadas([msg('1', 'davi'), msg('2', 'paula')], nome, 'Enrick')
    expect(c).toEqual({ n: 2, quem: 'Davi and Paula', marcaram: false })
    expect(rotuloBotao(c, false)).toEqual({
      texto: '2 new',
      aria: 'Jump to the latest messages: 2 new, Davi and Paula',
    })
    const m = resumoChegadas([msg('1', 'davi', '@enrick')], nome, 'Enrick')
    expect(rotuloBotao(m, false).aria).toBe('Jump to the latest messages: 1 new, mentioned you')
    expect(rotuloBotao({ n: 0, quem: '', marcaram: false }, false).texto).toBe('')
    expect(rotuloBotao(c, true).texto).toBe('End of the reply')
  })
  test('announcement joins arrivals and prefers the mention', () => {
    expect(anuncio(0, null)).toBe('')
    expect(anuncio(1, null)).toBe('1 new message')
    expect(anuncio(3, null)).toBe('3 new messages')
    expect(anuncio(3, 'Davi')).toBe('Davi mentioned you')
  })
})

describe('scrolling', () => {
  const base = {
    noFim: true,
    lendoResposta: false,
    minha: false,
    deAgente: true,
    alturaUltima: 100,
    visivel: 600,
  }
  test('short sticks to the bottom', () => expect(decideRolagem(base)).toBe('fim'))
  test('reply taller than the screen stops at the start', () =>
    expect(decideRolagem({ ...base, alturaUltima: 900 })).toBe('inicio'))
  test('reading the long reply or higher up: nothing moves', () => {
    expect(decideRolagem({ ...base, alturaUltima: 1400, lendoResposta: true })).toBe('fica')
    expect(decideRolagem({ ...base, noFim: false })).toBe('fica')
  })
  test('long reply already opened at the start does not pull back', () =>
    expect(decideRolagem({ ...base, alturaUltima: 1400, jaAbriu: true })).toBe('fim'))
  test('my message always goes to the end', () =>
    expect(decideRolagem({ ...base, noFim: false, minha: true, deAgente: false })).toBe('fim'))
  test('long message from a person sticks to the bottom', () =>
    expect(decideRolagem({ ...base, deAgente: false, alturaUltima: 900 })).toBe('fim'))
})

describe('conversa relida depois de uma queda', () => {
  test('o que não estava na tela e não é meu conta como novo', () => {
    const antes = [msg('1', 'davi'), msg('2', 'eu', 'ok', 'pessoa')]
    const depois = [
      ...antes,
      msg('3', 'paula'),
      msg('4', 'eu', 'eu de outro aparelho', 'pessoa'),
      msg('5', 'davi'),
    ]
    expect(chegadasNaRecarga(antes, depois, 'eu').map((m) => m.id)).toEqual(['3', '5'])
  })
  test('nada novo: nada conta', () => {
    const l = [msg('1', 'davi')]
    expect(chegadasNaRecarga(l, l, 'eu')).toEqual([])
  })
})
