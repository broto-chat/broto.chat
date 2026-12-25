import { describe, expect, test } from 'bun:test'
import { argsWithoutScreen, JS_READ, jsPreencher, keyboardEvents, mouseEvents } from './page'
import { pngSize } from './screen'

/** Roda o script da página num DOM mínimo: um só campo, do tipo dado. */
function exec(
  js: string,
  type: string,
  hostname = 'x.com',
  how: { select?: boolean; editavel?: boolean } = {},
) {
  class Field {
    _v = ''
    get value() {
      return this._v
    }
    set value(v: string) {
      this._v = v
    }
    type = type
    name = 'q'
    placeholder = ''
    form = null
    isContentEditable = how.editavel ?? false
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
  class Other {}
  const field = new Field()
  const document = { querySelector: () => field, querySelectorAll: () => [field] }
  const body = `const HTMLInputElement = ${how.select ? 'Outro' : 'Campo'}; const HTMLTextAreaElement = Outro; const HTMLSelectElement = Outro
    return ${js}`
  const r = new Function('document', 'location', 'Campo', 'Outro', 'Event', 'KeyboardEvent', body)(
    document,
    { hostname },
    Field,
    Other,
    Event,
    Event,
  )
  return { r, campo: field }
}

describe('jsPreencher with type (cofre_digitar)', () => {
  test('the password only goes into a password field', () => {
    expect(() => exec(jsPreencher('q', 'segredo', false, 'senha'), 'text')).toThrow(
      'the password only goes in a password field',
    )
    const ok = exec(jsPreencher('q', 'segredo', false, 'senha'), 'password')
    expect(ok.campo.value).toBe('segredo')
  })

  test('the username does not go into a password field', () => {
    expect(() => exec(jsPreencher('q', 'ana', false, 'usuario'), 'password')).toThrow(
      'the username does not go in a password field',
    )
    expect(exec(jsPreencher('q', 'ana', false, 'usuario'), 'text').campo.value).toBe('ana')
  })

  test('without a type (navegador_preencher) nothing changes', () => {
    expect(exec(jsPreencher('q', 'x', false), 'text').campo.value).toBe('x')
  })

  test('the vault item only applies on its own site', () => {
    const js = jsPreencher('q', 'segredo', false, 'senha', 'banco.com')
    expect(() => exec(js, 'password', 'evil.com')).toThrow('not valid for the site')
    expect(() => exec(js, 'password', 'banco.com.evil.com')).toThrow('not valid for the site')
    expect(exec(js, 'password', 'banco.com').campo.value).toBe('segredo')
    expect(exec(js, 'password', 'www.banco.com').campo.value).toBe('segredo')
  })

  test('select, textarea and contenteditable do not receive a vault value', () => {
    const js = jsPreencher('q', 'segredo', false, 'senha')
    expect(() => exec(js, 'password', 'x.com', { select: true })).toThrow(
      'only fills text or password fields',
    )
    expect(() => exec(js, 'password', 'x.com', { editavel: true })).toThrow(
      'only fills text or password fields',
    )
    const u = jsPreencher('q', 'ana', false, 'usuario')
    expect(() => exec(u, 'text', 'x.com', { select: true })).toThrow('only fills text or password fields')
    expect(() => exec(u, 'text', 'x.com', { editavel: true })).toThrow('only fills text or password fields')
  })
})

type FakeElement = Record<string, unknown>

function fakeDocument(text: string, elements: FakeElement[] = []) {
  return {
    title: '',
    links: [],
    body: { innerText: text },
    querySelectorAll: (selector: string) => {
      if (selector === '*') return elements
      if (selector.startsWith('input:not([type=hidden]):not([type=password])'))
        return elements.filter((e) => e.localName === 'input')
      return []
    },
  }
}

function fakeElement(localName: string, extra: FakeElement = {}, size = 100): FakeElement {
  return {
    localName,
    getBoundingClientRect: () => ({ width: size, height: size }),
    ...extra,
  }
}

function read(document: ReturnType<typeof fakeDocument>) {
  return new Function('document', 'location', 'getComputedStyle', `return ${JS_READ}`)(
    document,
    { href: 'https://x.com' },
    (el: FakeElement) => ({ visibility: el.hidden ? 'hidden' : 'visible' }),
  ) as { naTela: string[]; naTelaIlegivel: boolean }
}

describe('screen check reading', () => {
  test('reads text and fields inside frames, at any depth', () => {
    const inner = fakeDocument('deep value', [fakeElement('input', { value: 'typed value' })])
    const outer = fakeDocument('frame value', [fakeElement('iframe', { contentDocument: inner })])
    const r = read(fakeDocument('top', [fakeElement('iframe', { contentDocument: outer })]))
    expect(r.naTela).toEqual(expect.arrayContaining(['top', 'frame value', 'deep value', 'typed value']))
    expect(r.naTelaIlegivel).toBe(false)
  })

  test('reads inside an open shadow root', () => {
    const shadowRoot = {
      ...fakeDocument('', [fakeElement('input', { value: 'shadow field' })]),
      childNodes: [{ nodeType: 1, localName: 'p', innerText: 'shadow text' }],
    }
    const r = read(fakeDocument('top', [fakeElement('div', { shadowRoot })]))
    expect(r.naTela).toEqual(expect.arrayContaining(['shadow text', 'shadow field']))
  })

  test('reads text placed directly in a shadow root, not comments or styles', () => {
    const shadowRoot = {
      ...fakeDocument('', []),
      childNodes: [
        { nodeType: 3, textContent: 'loose text' },
        { nodeType: 8, textContent: 'a comment' },
        { nodeType: 1, localName: 'style', textContent: 'p {}' },
      ],
    }
    const r = read(fakeDocument('top', [fakeElement('div', { shadowRoot })]))
    expect(r.naTela).toContain('loose text')
    expect(r.naTela).not.toContain('a comment')
    expect(r.naTela).not.toContain('p {}')
  })

  for (const tag of ['iframe', 'frame', 'object', 'embed'])
    test(`a visible ${tag} that cannot be read is reported`, () => {
      const r = read(fakeDocument('top', [fakeElement(tag, { contentDocument: null })]))
      expect(r.naTelaIlegivel).toBe(true)
    })

  test('a frame nobody can see does not count', () => {
    const r = read(
      fakeDocument('top', [
        fakeElement('iframe', { contentDocument: null }, 1),
        fakeElement('iframe', { contentDocument: null, hidden: true }),
      ]),
    )
    expect(r.naTelaIlegivel).toBe(false)
  })
})

describe('headless browser', () => {
  test('opens without a window, with the agent profile and never over a network port', () => {
    const a = argsWithoutScreen('/p/.navegador', 'https://x.com', 1280, 800)
    expect(a).toContain('--headless=new')
    expect(a).toContain('--user-data-dir=/p/.navegador')
    expect(a).toContain('--window-size=1280,800')
    expect(a.at(-1)).toBe('https://x.com')
    expect(a.some((x) => x.startsWith('--remote-debugging-port'))).toBe(false)
    expect(a).not.toContain('--no-sandbox')
    expect(argsWithoutScreen('/p', 'https://x.com', 1, 1, true)).toContain('--no-sandbox')
  })

  test('a click becomes move, press and release at the same point', () => {
    const ev = mouseEvents({ acao: 'clicar', x: 10.4, y: 20.6 })
    expect(ev.map((e) => e.params.type)).toEqual(['mouseMoved', 'mousePressed', 'mouseReleased'])
    expect(ev.every((e) => e.params.x === 10 && e.params.y === 21)).toBe(true)
    expect(ev[1]?.params.button).toBe('left')
  })

  test('dragging releases at the destination, and scrolling respects the direction', () => {
    const drag = mouseEvents({ acao: 'arrastar', x: 1, y: 1, ate: { x: 50, y: 60 } })
    expect(drag.at(-1)?.params).toMatchObject({ type: 'mouseReleased', x: 50, y: 60 })
    expect(mouseEvents({ acao: 'rolar', direcao: 'cima', quantidade: 2 })[0]?.params).toMatchObject({
      type: 'mouseWheel',
      deltaY: -200,
      deltaX: 0,
    })
    expect(() => mouseEvents({ acao: 'chutar' })).toThrow('unknown mouse action')
  })

  test('named keys and combinations become events; an unknown one errors', () => {
    const enter = keyboardEvents('Return')
    expect(enter.map((e) => e.params.type)).toEqual(['keyDown', 'keyUp'])
    expect(enter[0]?.params).toMatchObject({ key: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
    const everything = keyboardEvents('ctrl+a')[0]?.params
    expect(everything).toMatchObject({ key: 'a', code: 'KeyA', modifiers: 2 })
    // com ctrl a tecla não digita a letra
    expect(everything?.text).toBeUndefined()
    expect(keyboardEvents('shift+Tab')[0]?.params).toMatchObject({ key: 'Tab', modifiers: 8 })
    expect(keyboardEvents('Tab Tab')).toHaveLength(4)
    expect(() => keyboardEvents('F13')).toThrow('unknown key')
    expect(() => keyboardEvents('hiper+a')).toThrow('unknown key')
  })
})

describe('tamanhoDoPng', () => {
  test('reads width and height from the header; anything that is not a PNG returns null', () => {
    const png =
      'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAYAAACddGYaAAAAEklEQVR4nGNgYGD4z8DAwMDAAAAJAAH/6+R0AAAAAElFTkSuQmCC'
    expect(pngSize(png)).toEqual({ largura: 3, altura: 2 })
    expect(pngSize(Buffer.from('this is not an image at all, just long text').toString('base64'))).toBeNull()
  })
})

describe('JS_READ (what is checked before a capture)', () => {
  const field = (value: string, type = 'text', width = 10) => ({
    type,
    value,
    name: '',
    id: '',
    tagName: 'INPUT',
    labels: null,
    placeholder: '',
    innerText: '',
    getAttribute: () => null,
    getBoundingClientRect: () => ({ width, height: width }),
  })
  const read = (fields: unknown[], innerText = '') =>
    new Function('document', 'location', `return ${JS_READ}`)(
      { title: '', links: [], body: { innerText }, querySelectorAll: () => fields },
      { href: 'https://x.com' },
    ) as { naTela: string[]; naTelaCortada: boolean }

  test('brings long values, fields past the 60th, textareas and text past the cut', () => {
    const long = 'k'.repeat(500)
    const fields = [
      ...Array.from({ length: 60 }, () => field('')),
      field(long),
      field('in-a-textarea', 'textarea'),
      field('off-screen', 'text', 0),
    ]
    const { naTela, naTelaCortada } = read(fields, `${'x'.repeat(20_000)}end-of-page`)
    expect(naTelaCortada).toBe(false)
    expect(naTela).toContain(long)
    expect(naTela).toContain('in-a-textarea')
    expect(naTela).not.toContain('off-screen')
    expect(naTela[0]).toEndWith('end-of-page')
  })

  test('stays under the size limit and says when the reading was cut', () => {
    const huge = 'x'.repeat(3_000_000)
    for (const page of [read([field('a')], huge), read([field(huge), field('a')])]) {
      expect(page.naTelaCortada).toBe(true)
      expect(page.naTela.join('').length).toBeLessThanOrEqual(1_000_000)
    }
    const many = read(Array.from({ length: 30 }, () => field('y'.repeat(100_000))))
    expect(many.naTelaCortada).toBe(true)
    expect(many.naTela.join('').length).toBeLessThanOrEqual(1_000_000)
  })
})
