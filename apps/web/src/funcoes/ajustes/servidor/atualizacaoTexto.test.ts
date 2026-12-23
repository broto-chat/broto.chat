import { describe, expect, test } from 'bun:test'
import type { EstadoAtualizacao } from '@broto/tipos'
import { faixaDe, notasCurtas, porcentoDe, situacao } from './atualizacaoTexto'

const base: EstadoAtualizacao = {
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
    expect(faixaDe({ disponivel: '1.0.0' }, base, null)).toEqual({ de: 'app', versao: '1.0.0' })
    expect(faixaDe({ disponivel: null }, { ...base, nova: null }, null)).toBeNull()
    expect(faixaDe(null, null, null)).toBeNull()
  })

  test('server with button, without button (docker) and updating', () => {
    expect(faixaDe(null, base, null)).toEqual({
      de: 'servidor',
      versao: '0.3.0',
      botao: true,
      atualizando: false,
    })
    expect(faixaDe(null, { ...base, modo: 'docker', podeAplicar: false }, null)).toMatchObject({
      botao: false,
    })
    expect(faixaDe(null, { ...base, atualizandoDesde: 5 }, '0.3.0')).toMatchObject({ atualizando: true })
  })

  test('"later" hides only that version', () => {
    expect(faixaDe(null, base, '0.3.0')).toBeNull()
    expect(faixaDe(null, base, '0.2.9')).not.toBeNull()
    expect(faixaDe({ disponivel: '1.0.0' }, null, '1.0.0')).toBeNull()
  })

  test('no known installation, nothing', () => {
    expect(faixaDe(null, { ...base, modo: 'nenhum' }, null)).toBeNull()
  })
})

describe('status', () => {
  test('each state in one sentence', () => {
    expect(situacao(base)).toBe('Version 0.3.0 is ready.')
    expect(situacao({ ...base, nova: null })).toBe('Up to date.')
    expect(situacao({ ...base, atualizandoDesde: 1 })).toContain('reloads on its own')
    expect(situacao({ ...base, resultado: { ok: false, versao: null, erro: 'did not start', em: 1 } })).toBe(
      'The update failed: did not start. The previous version is still live.',
    )
    expect(situacao({ ...base, nova: null, erro: 'GitHub responded 503' })).toContain('503')
    expect(
      situacao({ ...base, nova: null, resultado: { ok: true, versao: '0.2.0', erro: null, em: 1 } }),
    ).toBe('Updated to 0.2.0.')
  })

  test('notes without markdown titles or the full changelog', () => {
    expect(notasCurtas('## Highlights\n\n- Version banner\n* Button\n\n**Full Changelog**: x')).toEqual([
      'Highlights',
      'Version banner',
      'Button',
    ])
    expect(notasCurtas('Full Changelog: x\nok')).toEqual(['ok'])
  })
})

test('the download percentage only appears when the size is known', () => {
  expect(porcentoDe(null)).toBeNull()
  expect(porcentoDe({ feitos: 10, total: 0 })).toBeNull()
  expect(porcentoDe({ feitos: 57, total: 100 })).toBe(57)
  expect(porcentoDe({ feitos: 120, total: 100 })).toBe(100)
})
