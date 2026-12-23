import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { agenteOcupado, CartaoComPonteiro } from './CartaoComPonteiro'

describe('agent card with pointer', () => {
  test('thinking or working is busy; the rest is not', () => {
    expect(agenteOcupado('pensando')).toBe(true)
    expect(agenteOcupado('trabalhando')).toBe(true)
    expect(agenteOcupado('parado')).toBe(false)
    expect(agenteOcupado('dormindo')).toBe(false)
    expect(agenteOcupado(undefined)).toBe(false)
  })

  test('keeps the card class and content', () => {
    const h = renderToStaticMarkup(
      <CartaoComPonteiro agente={{ id: 'a1', estado: 'parado' }} className="te-linha marcada">
        <span>Bia</span>
      </CartaoComPonteiro>,
    )
    expect(h).toBe('<div class="te-linha marcada"><span>Bia</span></div>')
  })

  test('wired into the Team list, the agent panel and the conversation opening', () => {
    const le = (f: string) => readFileSync(join(import.meta.dir, f), 'utf8')
    expect(le('../funcoes/equipe/Lista.tsx')).toMatch(
      /<CartaoComPonteiro\s+agente=\{a\}\s+rapido=\{false\}\s+className=\{`te-linha/,
    )
    expect(le('../funcoes/conversa/PainelAgente.tsx')).toContain(
      '<CartaoComPonteiro agente={agente} className="painel-identidade">',
    )
    expect(le('../funcoes/conversa/Conversa.tsx')).toContain(
      '<CartaoComPonteiro agente={agente} className="vazio-agente">',
    )
  })
})
