import { describe, expect, test } from 'bun:test'
import type { Run } from '@broto/types'
import { renderToStaticMarkup } from 'react-dom/server'
import { AguardandoRespostas } from './AguardandoRespostas'

const ex = (o: Partial<Run>) =>
  ({ id: 'e1', agenteId: 'g', estado: 'queued', tentarEm: null, passos: [], titulo: 'x', ...o }) as Run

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

describe('AguardandoRespostas with several runs', () => {
  test('collapses into one summary that counts working, waiting and paused', () => {
    const h = renderToStaticMarkup(
      <AguardandoRespostas
        ativas={[
          ex({ id: 'a', estado: 'running' }),
          ex({ id: 'b', estado: 'running' }),
          ex({ id: 'c', estado: 'waiting' }),
          ex({ id: 'd', tentarEm: Date.now() + 3_600_000 }),
        ]}
      />,
    )
    expect(h).toContain('2 agents working')
    expect(h).toContain('1 waiting for you')
    expect(h).toContain('1 paused')
    expect(h).toContain('aria-expanded="false"')
    expect(h).not.toContain('<li')
  })
})
