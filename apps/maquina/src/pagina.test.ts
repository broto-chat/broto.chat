import { describe, expect, test } from 'bun:test'
import { argsSemTela, eventosDoMouse, eventosDoTeclado, jsPreencher } from './pagina'
import { tamanhoDoPng } from './tela'

/** Roda o script da página num DOM mínimo: um só campo, do tipo dado. */
function roda(
  js: string,
  tipo: string,
  hostname = 'x.com',
  como: { select?: boolean; editavel?: boolean } = {},
) {
  class Campo {
    _v = ''
    get value() {
      return this._v
    }
    set value(v: string) {
      this._v = v
    }
    type = tipo
    name = 'q'
    placeholder = ''
    form = null
    isContentEditable = como.editavel ?? false
    labels = null
    innerText = ''
    getAttribute() {
      return null
    }
    getBoundingClientRect() {
      return { width: 10, height: 10 }
    }
    scrollIntoView() {}
    focus() {}
    dispatchEvent() {}
  }
  class Outro {}
  const campo = new Campo()
  const document = { querySelector: () => campo, querySelectorAll: () => [campo] }
  const corpo = `const HTMLInputElement = ${como.select ? 'Outro' : 'Campo'}; const HTMLTextAreaElement = Outro; const HTMLSelectElement = Outro
    return ${js}`
  const r = new Function('document', 'location', 'Campo', 'Outro', 'Event', 'KeyboardEvent', corpo)(
    document,
    { hostname },
    Campo,
    Outro,
    Event,
    Event,
  )
  return { r, campo }
}

describe('jsPreencher with type (cofre_digitar)', () => {
  test('the password only goes into a password field', () => {
    expect(() => roda(jsPreencher('q', 'segredo', false, 'senha'), 'text')).toThrow(
      'the password only goes in a password field',
    )
    const ok = roda(jsPreencher('q', 'segredo', false, 'senha'), 'password')
    expect(ok.campo.value).toBe('segredo')
  })

  test('the username does not go into a password field', () => {
    expect(() => roda(jsPreencher('q', 'ana', false, 'usuario'), 'password')).toThrow(
      'the username does not go in a password field',
    )
    expect(roda(jsPreencher('q', 'ana', false, 'usuario'), 'text').campo.value).toBe('ana')
  })

  test('without a type (navegador_preencher) nothing changes', () => {
    expect(roda(jsPreencher('q', 'x', false), 'text').campo.value).toBe('x')
  })

  test('the vault item only applies on its own site', () => {
    const js = jsPreencher('q', 'segredo', false, 'senha', 'banco.com')
    expect(() => roda(js, 'password', 'evil.com')).toThrow('not valid for the site')
    expect(() => roda(js, 'password', 'banco.com.evil.com')).toThrow('not valid for the site')
    expect(roda(js, 'password', 'banco.com').campo.value).toBe('segredo')
    expect(roda(js, 'password', 'www.banco.com').campo.value).toBe('segredo')
  })

  test('select, textarea and contenteditable do not receive a vault value', () => {
    const js = jsPreencher('q', 'segredo', false, 'senha')
    expect(() => roda(js, 'password', 'x.com', { select: true })).toThrow(
      'only fills text or password fields',
    )
    expect(() => roda(js, 'password', 'x.com', { editavel: true })).toThrow(
      'only fills text or password fields',
    )
    const u = jsPreencher('q', 'ana', false, 'usuario')
    expect(() => roda(u, 'text', 'x.com', { select: true })).toThrow('only fills text or password fields')
    expect(() => roda(u, 'text', 'x.com', { editavel: true })).toThrow('only fills text or password fields')
  })
})

describe('headless browser', () => {
  test('opens without a window, with the agent profile and never over a network port', () => {
    const a = argsSemTela('/p/.navegador', 'https://x.com', 1280, 800)
    expect(a).toContain('--headless=new')
    expect(a).toContain('--user-data-dir=/p/.navegador')
    expect(a).toContain('--window-size=1280,800')
    expect(a.at(-1)).toBe('https://x.com')
    expect(a.some((x) => x.startsWith('--remote-debugging-port'))).toBe(false)
    expect(a).not.toContain('--no-sandbox')
    expect(argsSemTela('/p', 'https://x.com', 1, 1, true)).toContain('--no-sandbox')
  })

  test('a click becomes move, press and release at the same point', () => {
    const ev = eventosDoMouse({ acao: 'clicar', x: 10.4, y: 20.6 })
    expect(ev.map((e) => e.params.type)).toEqual(['mouseMoved', 'mousePressed', 'mouseReleased'])
    expect(ev.every((e) => e.params.x === 10 && e.params.y === 21)).toBe(true)
    expect(ev[1]?.params.button).toBe('left')
  })

  test('dragging releases at the destination, and scrolling respects the direction', () => {
    const arrasta = eventosDoMouse({ acao: 'arrastar', x: 1, y: 1, ate: { x: 50, y: 60 } })
    expect(arrasta.at(-1)?.params).toMatchObject({ type: 'mouseReleased', x: 50, y: 60 })
    expect(eventosDoMouse({ acao: 'rolar', direcao: 'cima', quantidade: 2 })[0]?.params).toMatchObject({
      type: 'mouseWheel',
      deltaY: -200,
      deltaX: 0,
    })
    expect(() => eventosDoMouse({ acao: 'chutar' })).toThrow('unknown mouse action')
  })

  test('named keys and combinations become events; an unknown one errors', () => {
    const enter = eventosDoTeclado('Return')
    expect(enter.map((e) => e.params.type)).toEqual(['keyDown', 'keyUp'])
    expect(enter[0]?.params).toMatchObject({ key: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
    const tudo = eventosDoTeclado('ctrl+a')[0]?.params
    expect(tudo).toMatchObject({ key: 'a', code: 'KeyA', modifiers: 2 })
    // com ctrl a tecla não digita a letra
    expect(tudo?.text).toBeUndefined()
    expect(eventosDoTeclado('shift+Tab')[0]?.params).toMatchObject({ key: 'Tab', modifiers: 8 })
    expect(eventosDoTeclado('Tab Tab')).toHaveLength(4)
    expect(() => eventosDoTeclado('F13')).toThrow('unknown key')
    expect(() => eventosDoTeclado('hiper+a')).toThrow('unknown key')
  })
})

describe('tamanhoDoPng', () => {
  test('reads width and height from the header; anything that is not a PNG returns null', () => {
    const png =
      'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAYAAACddGYaAAAAEklEQVR4nGNgYGD4z8DAwMDAAAAJAAH/6+R0AAAAAElFTkSuQmCC'
    expect(tamanhoDoPng(png)).toEqual({ largura: 3, altura: 2 })
    expect(
      tamanhoDoPng(Buffer.from('this is not an image at all, just long text').toString('base64')),
    ).toBeNull()
  })
})
