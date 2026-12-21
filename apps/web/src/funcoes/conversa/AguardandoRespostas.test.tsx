import { describe, expect, test } from 'bun:test'
import type { Execucao } from '@broto/tipos'
import { renderToStaticMarkup } from 'react-dom/server'
import { AguardandoRespostas } from './AguardandoRespostas'

const ex = (o: Partial<Execucao>) =>
  ({ id: 'e1', agenteId: 'g', estado: 'na_fila', tentarEm: null, passos: [], titulo: 'x', ...o }) as Execucao

describe('AguardandoRespostas', () => {
  test('esperando o limite voltar aparece em pausa, com a hora, e não trabalhando', () => {
    const h = renderToStaticMarkup(
      <AguardandoRespostas ativas={[ex({ tentarEm: Date.now() + 3 * 3_600_000 })]} />,
    )
    expect(h).toContain('Paused')
    expect(h).toContain('back ')
    expect(h).not.toContain('Working')
    expect(h).not.toContain('girando')
    expect(h).not.toContain('about to start')
  })

  test('na fila para começar já segue trabalhando', () => {
    const h = renderToStaticMarkup(<AguardandoRespostas ativas={[ex({})]} />)
    expect(h).toContain('Working')
    expect(h).toContain('about to start')
    expect(h).not.toContain('Paused')
  })
})
