import { describe, expect, test } from 'bun:test'
import { symbolOfId } from '@broto/types'
import { renderToStaticMarkup } from 'react-dom/server'
import { WorkspaceMark } from './WorkspaceMark'

describe('marca do workspace', () => {
  test('the logo comes before the symbol', () => {
    const h = renderToStaticMarkup(
      <WorkspaceMark id="x" simbolo="icone:estrela:bleu" logo="data:image/png;base64,abc" />,
    )
    expect(h).toContain('<img')
    expect(h).not.toContain('agente-bleu')
  })

  test('without a logo, the chosen symbol', () => {
    expect(renderToStaticMarkup(<WorkspaceMark id="x" simbolo="icone:estrela:bleu" />)).toContain(
      '--cor-perfil:var(--agente-bleu)',
    )
  })

  test('without a symbol, or with the Broto, the one derived from the id', () => {
    const fromId = `--cor-perfil:var(--agente-${symbolOfId('x').cor})`
    expect(renderToStaticMarkup(<WorkspaceMark id="x" />)).toContain(fromId)
    expect(renderToStaticMarkup(<WorkspaceMark id="x" simbolo="icone:mascote:ouro" />)).toContain(fromId)
  })
})
