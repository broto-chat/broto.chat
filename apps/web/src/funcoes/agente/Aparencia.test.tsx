import { describe, expect, test } from 'bun:test'
import { type Agente, CORES_BROTO, defineIdioma } from '@broto/tipos'
import { renderToStaticMarkup } from 'react-dom/server'
import { Aparencia } from './Aparencia'

const agente = {
  id: 'a',
  nome: 'Seiva',
  cor: 'bleu',
  chapeu: 'nenhum',
  expressao: 'auto',
} as unknown as Agente

describe('cores em Aparência', () => {
  test('o botão diz o nome da cor, não o código', () => {
    const html = renderToStaticMarkup(<Aparencia agente={agente} />)
    for (const cor of CORES_BROTO) expect(html).not.toContain(`<span>${cor}</span>`)
    expect(html).toContain('<span>Azul</span>')
  })
})
