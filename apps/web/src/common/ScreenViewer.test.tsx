import { describe, expect, it } from 'bun:test'
import type { Run } from '@broto/types'
import { renderToStaticMarkup } from 'react-dom/server'
import { DoingBody } from './ScreenViewer'

const run = {
  agenteId: 'ag-teo',
  passos: [
    { texto: 'Read the page', estado: 'feito', em: 1 },
    { texto: 'Ran the tests', estado: 'rodando', em: 2 },
  ],
} as unknown as Run

describe('screen viewer side panel', () => {
  it('lists the latest steps first', () => {
    const h = renderToStaticMarkup(<DoingBody nome="Teo" run={run} />)
    expect(h).toContain('What Teo is doing')
    expect(h).toContain('2 steps')
    expect(h.indexOf('Ran the tests')).toBeLessThan(h.indexOf('Read the page'))
  })

  it('says when the agent is not working', () => {
    expect(renderToStaticMarkup(<DoingBody nome="Teo" />)).toContain('Teo is not working right now.')
  })
})
