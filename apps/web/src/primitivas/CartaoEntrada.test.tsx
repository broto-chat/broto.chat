import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { CartaoEntrada, MEDIDAS_ENTRADA, TrioEntrada } from './CartaoEntrada'
import { Jardim, sorteiaJardim, TOTAL_JARDIM } from './Jardim'

const read = (caminho: string) => readFileSync(new URL(caminho, import.meta.url), 'utf8')
const inicioCss = read('../../../desktop/recursos/inicio/inicio.css')
const inicioJs = read('../../../desktop/recursos/inicio/inicio.js')
const entradaCss = read('../entrada.css')

describe('entry screens garden', () => {
  test('the draw matches the desktop app (inicio.js)', () => {
    const fonte = inicioJs.slice(inicioJs.indexOf('const CORES'), inicioJs.indexOf('// ---- screens'))
    const feitos: Record<string, string>[] = []
    const documento = {
      querySelector: () => ({ append: (b: Record<string, string>) => feitos.push(b) }),
      createElement: () => {
        const b: Record<string, unknown> = {}
        b.style = { setProperty: (k: string, v: string) => (b[k] = v) }
        b.setAttribute = (k: string, v: string) => (b[k] = v)
        return b
      },
    }
    new Function('document', '$', fonte)(documento, () => documento.querySelector())
    const plantas = sorteiaJardim()
    expect(feitos.length).toBe(TOTAL_JARDIM)
    feitos.forEach((b, i) => {
      const p = plantas[i]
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
    for (const p of sorteiaJardim()) {
      expect(p.esquerda <= 32 || p.esquerda >= 68).toBe(true)
      expect(p.tamanho).toBeGreaterThanOrEqual(18)
      expect(p.tamanho).toBeLessThanOrEqual(48)
    }
  })

  test('22 Brotos are hidden from screen readers', () => {
    const h = renderToStaticMarkup(<Jardim />)
    expect(h).toContain('aria-hidden="true"')
    expect(h.match(/<broto-pet/g)?.length).toBe(TOTAL_JARDIM)
  })
})

describe('entry card', () => {
  test('the key measurements match inicio.css', () => {
    const cartao = inicioCss.slice(inicioCss.indexOf('\n.cartao {'), inicioCss.indexOf('@keyframes entra'))
    expect(cartao).toContain(`width: min(${MEDIDAS_ENTRADA.largura}px, 100%)`)
    expect(cartao).toContain(`border-radius: ${MEDIDAS_ENTRADA.raio}px`)
    expect(cartao).toContain(`padding: ${MEDIDAS_ENTRADA.padding}`)
    const nosso = entradaCss.slice(
      entradaCss.indexOf('.entrada-cartao {'),
      entradaCss.indexOf('@keyframes entra'),
    )
    expect(nosso).toContain(`width: min(${MEDIDAS_ENTRADA.largura}px, 100%)`)
    expect(nosso).toContain(`border-radius: ${MEDIDAS_ENTRADA.raio}px`)
    expect(nosso).toContain(`padding: ${MEDIDAS_ENTRADA.padding}`)
  })

  test('both places bring no color of their own: tokens only', () => {
    const semCor = (css: string) => css.replace(/rgba?\([^)]*\)|#000\b/g, '')
    expect(semCor(inicioCss)).not.toMatch(/#[0-9a-fA-F]{3,6}\b/)
    expect(semCor(entradaCss)).not.toMatch(/#[0-9a-fA-F]{3,6}\b/)
  })

  test('with reduced motion: Brotos still and card without animation', () => {
    for (const css of [inicioCss, entradaCss]) {
      const bloco = css.slice(css.indexOf('prefers-reduced-motion: reduce'))
      expect(bloco).toContain('animation: none')
    }
  })

  test('shows the trio, the title and the bottom line', () => {
    const h = renderToStaticMarkup(
      <CartaoEntrada cabecalho={<TrioEntrada />} passo="entrar" fora="Senhas no cofre.">
        <h1>Entrar no broto.chat</h1>
      </CartaoEntrada>,
    )
    expect(h).toContain('entrada-cartao')
    expect(h).toContain('Entrar no broto.chat')
    expect(h).toContain('Senhas no cofre.')
    expect(h.match(/<broto-pet/g)?.length).toBe(TOTAL_JARDIM + 3)
  })
})
