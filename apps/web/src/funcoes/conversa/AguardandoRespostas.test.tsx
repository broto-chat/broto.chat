import { describe, expect, test } from 'bun:test'
import type { Execucao } from '@broto/tipos'
import { renderToStaticMarkup } from 'react-dom/server'
import { AguardandoRespostas } from './AguardandoRespostas'

const ex = (o: Partial<Execucao>) =>
  ({ id: 'e1', agenteId: 'g', estado: 'queued', tentarEm: null, passos: [], titulo: 'x', ...o }) as Execucao

describe('AguardandoRespostas', () => {
  test('waiting for the limit to return shows as paused, with the time, and not working', () => {
    const h = renderToStaticMarkup(
      <AguardandoRespostas ativas={[ex({ tentarEm: Date.now() + 3 * 3_600_000 })]} />,
    )
    expect(h).toContain('Paused')
    expect(h).toContain('back ')
    expect(h).not.toContain('Working')
    expect(h).not.toContain('girando')
    expect(h).not.toContain('about to start')
  })

  test('queued to start now keeps working', () => {
    const h = renderToStaticMarkup(<AguardandoRespostas ativas={[ex({})]} />)
    expect(h).toContain('Working')
    expect(h).toContain('about to start')
    expect(h).not.toContain('Paused')
  })
})
