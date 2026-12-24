import { describe, expect, test } from 'bun:test'
import { type Agent, BROTO_COLORS } from '@broto/types'
import { renderToStaticMarkup } from 'react-dom/server'
import { Aparencia } from './Aparencia'

const agente = {
  id: 'a',
  nome: 'Seiva',
  cor: 'bleu',
  chapeu: 'nenhum',
  expressao: 'auto',
} as unknown as Agent

describe('cores em Aparência', () => {
  test('o botão diz o nome da cor, não o código', () => {
    const html = renderToStaticMarkup(<Aparencia agente={agente} />)
    for (const cor of BROTO_COLORS) expect(html).not.toContain(`<span>${cor}</span>`)
    expect(html).toContain('<span>Blue</span>')
  })
})
