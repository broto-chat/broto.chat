import { describe, expect, test } from 'bun:test'
import type { Message } from '@broto/types'
import {
  arrivalsSummary,
  buttonLabel,
  decideScroll,
  firstNew,
  keepAtEnd,
  marked,
  placeAnnouncement,
  spokeWho,
} from './place'

const msg = (id: string, authorId: string, text = 'hi', typeAuthor: Message['autorTipo'] = 'agent') =>
  ({
    id,
    conversaId: 'c',
    threadId: null,
    autorTipo: typeAuthor,
    autorId: authorId,
    texto: text,
    partes: [],
    execucaoId: null,
    criadoEm: 0,
  }) as Message

describe('"New" line', () => {
  const list = [
    msg('1', 'eu', 'asks', 'person'),
    msg('2', 'davi'),
    msg('3', 'eu', 'ok', 'person'),
    msg('4', 'paula'),
  ]
  test('sits before the first unseen, skipping mine', () => {
    expect(firstNew(list, 1, 'eu')).toBe('4')
    expect(firstNew(list, 2, 'eu')).toBe('2')
  })
  test('no new or never-read conversation: no line', () => {
    expect(firstNew(list, 0, 'eu')).toBeNull()
    expect(firstNew([msg('a', 'davi'), msg('b', 'davi')], 2, 'eu')).toBeNull()
    expect(firstNew(list, 9, 'eu')).toBeNull()
  })
})

describe('jump to end button', () => {
  test('who spoke: up to two names, then "and N more"', () => {
    expect(spokeWho(['Davi'])).toBe('Davi')
    expect(spokeWho(['Davi', 'Paula', 'Davi'])).toBe('Davi and Paula')
    expect(spokeWho(['Davi', 'Paula', 'Tiago'])).toBe('Davi and 2 more')
  })
  test('mention by first name or full name', () => {
    expect(marked(msg('1', 'davi', 'olha isso @enrick'), 'Enrick Souza')).toBe(true)
    expect(marked(msg('1', 'davi', '@EnrickSouza veja'), 'Enrick Souza')).toBe(true)
    expect(marked(msg('1', 'davi', '@paula veja'), 'Enrick Souza')).toBe(false)
  })
  test('counter and label for the screen reader', () => {
    const nome = (m: Message) => (m.autorId === 'davi' ? 'Davi' : 'Paula')
    const c = arrivalsSummary([msg('1', 'davi'), msg('2', 'paula')], nome, 'Enrick')
    expect(c).toEqual({ n: 2, quem: 'Davi and Paula', marcaram: false })
    expect(buttonLabel(c, false)).toEqual({
      texto: '2 new',
      aria: 'Jump to the latest messages: 2 new, Davi and Paula',
    })
    const m = arrivalsSummary([msg('1', 'davi', '@enrick')], nome, 'Enrick')
    expect(buttonLabel(m, false).aria).toBe('Jump to the latest messages: 1 new, mentioned you')
    expect(buttonLabel({ n: 0, quem: '', marcaram: false }, false).texto).toBe('')
    expect(buttonLabel(c, true).texto).toBe('End of the reply')
  })
  test('announcement joins arrivals and prefers the mention', () => {
    expect(placeAnnouncement(0, null)).toBe('')
    expect(placeAnnouncement(1, null)).toBe('1 new message')
    expect(placeAnnouncement(3, null)).toBe('3 new messages')
    expect(placeAnnouncement(3, 'Davi')).toBe('Davi mentioned you')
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
  test('short sticks to the bottom', () => expect(decideScroll(base)).toBe('fim'))
  test('reply taller than the screen stops at the start', () =>
    expect(decideScroll({ ...base, alturaUltima: 900 })).toBe('inicio'))
  test('reading the long reply or higher up: nothing moves', () => {
    expect(decideScroll({ ...base, alturaUltima: 1400, lendoResposta: true })).toBe('fica')
    expect(decideScroll({ ...base, noFim: false })).toBe('fica')
  })
  test('long reply already opened at the start does not pull back', () =>
    expect(decideScroll({ ...base, alturaUltima: 1400, jaAbriu: true })).toBe('fim'))
  test('my message always goes to the end', () =>
    expect(decideScroll({ ...base, noFim: false, minha: true, deAgente: false })).toBe('fim'))
  test('long message from a person sticks to the bottom', () =>
    expect(decideScroll({ ...base, deAgente: false, alturaUltima: 900 })).toBe('fim'))
})

describe('the area above the field grows', () => {
  const list = () => ({ scrollTop: 500, scrollHeight: 1000 })

  test('at the end, it stays at the end', () => {
    const el = list()
    keepAtEnd(el, true)
    expect(el.scrollTop).toBe(1000)
  })

  test('whoever scrolled up is not pulled down', () => {
    const el = list()
    keepAtEnd(el, false)
    expect(el.scrollTop).toBe(500)
  })
})
