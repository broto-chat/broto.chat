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
    expect(h).toContain('Em pausa')
    expect(h).toContain('back ')
    expect(h).not.toContain('Trabalhando')
    expect(h).not.toContain('girando')
    expect(h).not.toContain('vai começar')
  })

  test('na fila para começar já segue trabalhando', () => {
    const h = renderToStaticMarkup(<AguardandoRespostas ativas={[ex({})]} />)
    expect(h).toContain('Trabalhando')
    expect(h).toContain('vai começar')
    expect(h).not.toContain('Em pausa')
  })
})
