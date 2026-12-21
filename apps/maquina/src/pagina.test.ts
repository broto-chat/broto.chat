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

describe('jsPreencher com tipo (cofre_digitar)', () => {
  test('a senha só entra em campo de senha', () => {
    expect(() => roda(jsPreencher('q', 'segredo', false, 'senha'), 'text')).toThrow(
      'the password only goes in a password field',
    )
    const ok = roda(jsPreencher('q', 'segredo', false, 'senha'), 'password')
    expect(ok.campo.value).toBe('segredo')
  })

  test('o usuário não entra em campo de senha', () => {
    expect(() => roda(jsPreencher('q', 'ana', false, 'usuario'), 'password')).toThrow(
      'the username does not go in a password field',
    )
    expect(roda(jsPreencher('q', 'ana', false, 'usuario'), 'text').campo.value).toBe('ana')
  })

  test('sem tipo (navegador_preencher) nada muda', () => {
    expect(roda(jsPreencher('q', 'x', false), 'text').campo.value).toBe('x')
  })

  test('o item do cofre só vale no site dele', () => {
    const js = jsPreencher('q', 'segredo', false, 'senha', 'banco.com')
    expect(() => roda(js, 'password', 'evil.com')).toThrow('not valid for the site')
    expect(() => roda(js, 'password', 'banco.com.evil.com')).toThrow('not valid for the site')
    expect(roda(js, 'password', 'banco.com').campo.value).toBe('segredo')
    expect(roda(js, 'password', 'www.banco.com').campo.value).toBe('segredo')
  })

  test('select, textarea e contenteditable não recebem valor do cofre', () => {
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

describe('navegador sem tela', () => {
  test('abre sem janela, com o perfil do agente e nunca por porta de rede', () => {
    const a = argsSemTela('/p/.navegador', 'https://x.com', 1280, 800)
    expect(a).toContain('--headless=new')
    expect(a).toContain('--user-data-dir=/p/.navegador')
    expect(a).toContain('--window-size=1280,800')
    expect(a.at(-1)).toBe('https://x.com')
    expect(a.some((x) => x.startsWith('--remote-debugging-port'))).toBe(false)
    expect(a).not.toContain('--no-sandbox')
    expect(argsSemTela('/p', 'https://x.com', 1, 1, true)).toContain('--no-sandbox')
  })

  test('o clique vira mover, apertar e soltar no mesmo ponto', () => {
    const ev = eventosDoMouse({ acao: 'clicar', x: 10.4, y: 20.6 })
    expect(ev.map((e) => e.params.type)).toEqual(['mouseMoved', 'mousePressed', 'mouseReleased'])
    expect(ev.every((e) => e.params.x === 10 && e.params.y === 21)).toBe(true)
    expect(ev[1]?.params.button).toBe('left')
  })

  test('arrastar solta no destino, e rolar respeita a direção', () => {
    const arrasta = eventosDoMouse({ acao: 'arrastar', x: 1, y: 1, ate: { x: 50, y: 60 } })
    expect(arrasta.at(-1)?.params).toMatchObject({ type: 'mouseReleased', x: 50, y: 60 })
    expect(eventosDoMouse({ acao: 'rolar', direcao: 'cima', quantidade: 2 })[0]?.params).toMatchObject({
      type: 'mouseWheel',
      deltaY: -200,
      deltaX: 0,
    })
    expect(() => eventosDoMouse({ acao: 'chutar' })).toThrow('unknown mouse action')
  })

  test('teclas com nome e combinações viram eventos; desconhecida dá erro', () => {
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
  test('lê a largura e a altura do cabeçalho; o que não é PNG volta null', () => {
    const png =
      'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAYAAACddGYaAAAAEklEQVR4nGNgYGD4z8DAwMDAAAAJAAH/6+R0AAAAAElFTkSuQmCC'
    expect(tamanhoDoPng(png)).toEqual({ largura: 3, altura: 2 })
    expect(tamanhoDoPng(Buffer.from('não é imagem nenhuma, só texto comprido').toString('base64'))).toBeNull()
  })
})
