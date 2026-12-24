import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { drawGarden, Garden, TOTAL_GARDEN } from './Garden'
import { INPUT_MEASURES, InputCard, TrioInput } from './InputCard'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const cssStart = read('../../../desktop/recursos/inicio/inicio.css')
const jsStart = read('../../../desktop/recursos/inicio/inicio.js')
const cssInput = read('../entry.css')

describe('entry screens garden', () => {
  test('the draw matches the desktop app (inicio.js)', () => {
    const source = jsStart.slice(jsStart.indexOf('const CORES'), jsStart.indexOf('// ---- screens'))
    const done: Record<string, string>[] = []
    const documento = {
      querySelector: () => ({ append: (b: Record<string, string>) => done.push(b) }),
      createElement: () => {
        const b: Record<string, unknown> = {}
        b.style = { setProperty: (k: string, v: string) => (b[k] = v) }
        b.setAttribute = (k: string, v: string) => (b[k] = v)
        return b
      },
    }
    new Function('document', '$', source)(documento, () => documento.querySelector())
    const plants = drawGarden()
    expect(done.length).toBe(TOTAL_GARDEN)
    done.forEach((b, i) => {
      const p = plants[i]
      expect(b.size).toBe(String(p?.tamanho))
      expect(b.color).toBe(p?.cor)
      expect(b.expression).toBe(p?.expressao)
      expect(b.frozen).toBe(String(p?.congelado))
      expect(b['--o']).toBe(String(p?.opacidade))
      expect(b['--x']).toBe(`${p?.dx}px`)
      expect(b['--y']).toBe(`${p?.dy}px`)
      expect(b['--t']).toBe(`${p?.duracao}s`)
      expect(b['--d']).toBe(`${p?.atraso}s`)
    })
  })

  test('the middle stays free for the card and the size goes from 18 to 48', () => {
    for (const p of drawGarden()) {
      expect(p.esquerda <= 32 || p.esquerda >= 68).toBe(true)
      expect(p.tamanho).toBeGreaterThanOrEqual(18)
      expect(p.tamanho).toBeLessThanOrEqual(48)
    }
  })

  test('22 Brotos are hidden from screen readers', () => {
    const h = renderToStaticMarkup(<Garden />)
    expect(h).toContain('aria-hidden="true"')
    expect(h.match(/<broto-pet/g)?.length).toBe(TOTAL_GARDEN)
  })
})

describe('entry card', () => {
  test('the key measurements match inicio.css', () => {
    const card = cssStart.slice(cssStart.indexOf('\n.cartao {'), cssStart.indexOf('@keyframes entra'))
    expect(card).toContain(`width: min(${INPUT_MEASURES.largura}px, 100%)`)
    expect(card).toContain(`border-radius: ${INPUT_MEASURES.raio}px`)
    expect(card).toContain(`padding: ${INPUT_MEASURES.padding}`)
    const our = cssInput.slice(cssInput.indexOf('.entrada-cartao {'), cssInput.indexOf('@keyframes entra'))
    expect(our).toContain(`width: min(${INPUT_MEASURES.largura}px, 100%)`)
    expect(our).toContain(`border-radius: ${INPUT_MEASURES.raio}px`)
    expect(our).toContain(`padding: ${INPUT_MEASURES.padding}`)
  })

  test('both places bring no color of their own: tokens only', () => {
    const withoutColor = (css: string) => css.replace(/rgba?\([^)]*\)|#000\b/g, '')
    expect(withoutColor(cssStart)).not.toMatch(/#[0-9a-fA-F]{3,6}\b/)
    expect(withoutColor(cssInput)).not.toMatch(/#[0-9a-fA-F]{3,6}\b/)
  })

  test('with reduced motion: Brotos still and card without animation', () => {
    for (const css of [cssStart, cssInput]) {
      const block = css.slice(css.indexOf('prefers-reduced-motion: reduce'))
      expect(block).toContain('animation: none')
    }
  })

  test('shows the trio, the title and the bottom line', () => {
    const h = renderToStaticMarkup(
      <InputCard cabecalho={<TrioInput />} passo="entrar" fora="Senhas no cofre.">
        <h1>Entrar no broto.chat</h1>
      </InputCard>,
    )
    expect(h).toContain('entrada-cartao')
    expect(h).toContain('Entrar no broto.chat')
    expect(h).toContain('Senhas no cofre.')
    expect(h.match(/<broto-pet/g)?.length).toBe(TOTAL_GARDEN + 3)
  })
})
