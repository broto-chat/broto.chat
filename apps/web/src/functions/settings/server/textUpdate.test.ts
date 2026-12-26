import { describe, expect, test } from 'bun:test'
import type { UpdateState } from '@broto/types'
import { changeItems, percentOf, rangeOf, shortNotes, situation } from './textUpdate'

const base: UpdateState = {
  modo: 'vps',
  atual: '0.2.0',
  nova: { versao: '0.3.0', notas: '', endereco: 'https://github.com/x', publicadaEm: null },
  procurouEm: 1,
  erro: null,
  automatica: true,
  podeAplicar: true,
  comando: null,
  atualizandoDesde: null,
  resultado: null,
}

describe('new version banner', () => {
  test('the app comes first; with nothing new, it does not appear', () => {
    expect(rangeOf({ disponivel: '1.0.0' }, base, null)).toEqual({ de: 'app', versao: '1.0.0' })
    expect(rangeOf({ disponivel: null }, { ...base, nova: null }, null)).toBeNull()
    expect(rangeOf(null, null, null)).toBeNull()
  })

  test('server with button, without button (docker) and updating', () => {
    expect(rangeOf(null, base, null)).toEqual({
      de: 'servidor',
      versao: '0.3.0',
      botao: true,
      atualizando: false,
    })
    expect(rangeOf(null, { ...base, modo: 'docker', podeAplicar: false }, null)).toMatchObject({
      botao: false,
    })
    expect(rangeOf(null, { ...base, atualizandoDesde: 5 }, '0.3.0')).toMatchObject({ atualizando: true })
  })

  test('"later" hides only that version', () => {
    expect(rangeOf(null, base, '0.3.0')).toBeNull()
    expect(rangeOf(null, base, '0.2.9')).not.toBeNull()
    expect(rangeOf({ disponivel: '1.0.0' }, null, '1.0.0')).toBeNull()
  })

  test('no known installation, nothing', () => {
    expect(rangeOf(null, { ...base, modo: 'nenhum' }, null)).toBeNull()
  })
})

describe('status', () => {
  test('each state in one sentence', () => {
    expect(situation(base)).toBe('Version 0.3.0 is ready.')
    expect(situation({ ...base, nova: null })).toBe('Up to date.')
    expect(situation({ ...base, atualizandoDesde: 1 })).toContain('reloads on its own')
    expect(situation({ ...base, resultado: { ok: false, versao: null, erro: 'did not start', em: 1 } })).toBe(
      'The update failed: did not start. The previous version is still live.',
    )
    expect(situation({ ...base, nova: null, erro: 'GitHub responded 503' })).toContain('503')
    expect(
      situation({ ...base, nova: null, resultado: { ok: true, versao: '0.2.0', erro: null, em: 1 } }),
    ).toBe('Updated to 0.2.0.')
  })

  test('notes without markdown titles or the full changelog', () => {
    expect(shortNotes('## Highlights\n\n- Version banner\n* Button\n\n**Full Changelog**: x')).toEqual([
      'Highlights',
      'Version banner',
      'Button',
    ])
    expect(shortNotes('Full Changelog: x\nok')).toEqual(['ok'])
  })
})

test('the changes are the items, not the headings or the changelog link', () => {
  expect(changeItems('## Highlights\n\n- Version banner\n* Button\n\n**Full Changelog**: x')).toEqual([
    'Version banner',
    'Button',
  ])
  expect(changeItems('Only prose')).toEqual([])
})

test('the download percentage only appears when the size is known', () => {
  expect(percentOf(null)).toBeNull()
  expect(percentOf({ feitos: 10, total: 0 })).toBeNull()
  expect(percentOf({ feitos: 57, total: 100 })).toBe(57)
  expect(percentOf({ feitos: 120, total: 100 })).toBe(100)
})
