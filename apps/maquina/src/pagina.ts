import { spawn } from 'node:child_process'
import type { EventEmitter } from 'node:events'
import { t } from './i18n'
import type { Allows } from './networkFilter'

export type AcaoPagina =
  | { acao: 'ler' }
  | { acao: 'clicar'; alvo: string }
  | {
      acao: 'preencher'
      alvo: string
      texto: string
      enviar?: boolean
      campo?: 'senha' | 'usuario'
      site?: string
    }

export interface Pagina {
  url: string
  titulo: string
  texto: string
  links: { texto: string; href: string }[]
  campos: { tipo: string; nome: string; rotulo: string; valor?: string }[]
}

export interface Navegador {
  aberto: boolean
  abre(url: string): Promise<void>
  avalia<T>(expressao: string, ms?: number): Promise<T>
  naAba<T>(metodo: string, params?: object, ms?: number): Promise<T>
  kill(): void
}

type Resposta = {
  id?: number
  result?: unknown
  error?: { message: string }
  method?: string
  params?: {
    sessionId?: string
    waitingForDebugger?: boolean
    requestId?: string
    targetInfo?: { targetId: string; type: string }
    request?: { url: string }
    responseStatusCode?: number
    responseHeaders?: { name: string; value: string }[]
  }
  sessionId?: string
}

export const ARGS_DEPURACAO = ['--remote-debugging-pipe']

export function lancaNavegador(
  bin: string,
  args: string[],
  env?: Record<string, string | undefined>,
  allows?: Allows,
): Navegador {
  if (args.some((a) => a.startsWith('--remote-debugging-port') || a.startsWith('--remote-debugging-address')))
    throw new Error(t('browser.debugPort'))
  const first = allows ? args.filter((a) => /^https?:/i.test(a)) : []
  const launch = args.map((a) => (first.includes(a) ? 'about:blank' : a))
  const proc = spawn(bin, [...ARGS_DEPURACAO, ...launch], {
    stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
    ...(env ? { env: env as NodeJS.ProcessEnv } : {}),
  })
  const entra = proc.stdio[3] as NodeJS.WritableStream
  const sai = proc.stdio[4] as NodeJS.ReadableStream
  let aberto = true
  let ultima = ''
  let n = 0
  let resto = ''
  const espera = new Map<number, (r: Resposta) => void>()
  const fecha = () => {
    aberto = false
    for (const f of espera.values()) f({ error: { message: t('browser.closed') } })
    espera.clear()
  }
  const ev = proc as unknown as EventEmitter
  ev.once('exit', fecha)
  ev.once('error', fecha)
  entra.on('error', () => {})
  sai.on('data', (d: Buffer) => {
    resto += d.toString('utf8')
    let i = resto.indexOf('\0')
    while (i >= 0) {
      const linha = resto.slice(0, i)
      resto = resto.slice(i + 1)
      try {
        const m = JSON.parse(linha) as Resposta
        if (m.id !== undefined) espera.get(m.id)?.(m)
        if (m.id !== undefined) espera.delete(m.id)
        else if (allows) guard(m, allows)
      } catch {}
      i = resto.indexOf('\0')
    }
  })
  const manda = <T>(method: string, params: object = {}, sessionId?: string, ms = 10_000) =>
    new Promise<T>((ok, falha) => {
      if (!aberto) return falha(new Error(t('browser.notOpenShort')))
      const id = ++n
      const prazo = setTimeout(() => {
        espera.delete(id)
        falha(new Error(t('page.timeout')))
      }, ms)
      espera.set(id, (r) => {
        clearTimeout(prazo)
        if (r.error) falha(new Error(r.error.message))
        else ok(r.result as T)
      })
      entra.write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`)
    })
  const autoAttach = (sessionId?: string) =>
    manda(
      'Target.setAutoAttach',
      { autoAttach: true, waitForDebuggerOnStart: true, flatten: true },
      sessionId,
    )
  const guarded = new Map<string, ReturnType<typeof Promise.withResolvers<string>>>()
  const sessionOf = (targetId: string) => {
    const known = guarded.get(targetId) ?? Promise.withResolvers<string>()
    known.promise.catch(() => {})
    guarded.set(targetId, known)
    return known
  }
  const intercepted = new Set<string>()
  const guard = (m: Resposta, allowed: Allows) => {
    const p = m.params
    if (m.method === 'Target.attachedToTarget' && p?.sessionId && p.targetInfo) {
      const session = p.sessionId
      const { targetId, type } = p.targetInfo
      if (intercepted.has(targetId)) {
        if (p.waitingForDebugger)
          sessionOf(targetId)
            .promise.then(() => manda('Runtime.runIfWaitingForDebugger', {}, session))
            .catch(() => {})
        return
      }
      intercepted.add(targetId)
      const resume = () => {
        sessionOf(targetId).resolve(session)
        manda('Runtime.runIfWaitingForDebugger', {}, session).catch(() => {})
      }
      Promise.all([manda('Fetch.enable', { patterns: INTERCEPT }, session), autoAttach(session)]).then(
        resume,
        (e: Error) => {
          if (FILTERED_BY_THE_PAGE.has(type)) return resume()
          sessionOf(targetId).reject(new Error(t('browser.noFilter', { reason: e.message })))
          manda('Target.closeTarget', { targetId }).catch(() => {})
        },
      )
    }
    if (m.method === 'Fetch.requestPaused' && p?.requestId) {
      const requestId = p.requestId
      Promise.resolve()
        .then(() => allowed(nextAddress(p)))
        .catch(() => false)
        .then((ok) =>
          ok
            ? manda('Fetch.continueRequest', { requestId }, m.sessionId)
            : manda('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }, m.sessionId),
        )
        .catch(() => {})
    }
  }
  const openTab = async (url: string) => {
    const r = await manda<{ targetId: string }>('Target.createTarget', { url: allows ? 'about:blank' : url })
    ultima = r.targetId
    if (!allows) return
    const session = await sessionOf(r.targetId).promise
    await manda('Page.navigate', { url }, session, 30_000).catch(() => {})
  }
  const closeBlankTabs = async () => {
    const { targetInfos } = await manda<{ targetInfos: { targetId: string; type: string; url: string }[] }>(
      'Target.getTargets',
    )
    for (const { targetId, type, url } of targetInfos)
      if (type === 'page' && url === 'about:blank' && targetId !== ultima)
        await manda('Target.closeTarget', { targetId })
  }
  const ready = allows
    ? autoAttach().then(async () => {
        for (const url of first) await openTab(url)
        if (first.length) await closeBlankTabs()
      })
    : Promise.resolve()
  ready.catch(() => proc.kill())
  const naAba = async <T>(metodo: string, params: object = {}, ms = 10_000): Promise<T> => {
    await ready
    const { targetInfos } = await manda<{ targetInfos: { targetId: string; type: string }[] }>(
      'Target.getTargets',
    )
    const paginas = targetInfos.filter((t) => t.type === 'page')
    const aba = paginas.find((t) => t.targetId === ultima) ?? paginas.at(-1)
    if (!aba) throw new Error(t('browser.noTab'))
    const { sessionId } = await manda<{ sessionId: string }>('Target.attachToTarget', {
      targetId: aba.targetId,
      flatten: true,
    })
    try {
      return await manda<T>(metodo, params, sessionId, ms)
    } finally {
      manda('Target.detachFromTarget', { sessionId }).catch(() => {})
    }
  }
  return {
    get aberto() {
      return aberto
    },
    async abre(url) {
      await ready
      await openTab(url)
    },
    naAba,
    async avalia<T>(expressao: string, ms = 10_000) {
      const r = await naAba<{
        result?: { value?: unknown }
        exceptionDetails?: { text?: string; exception?: { description?: string } }
      }>(
        'Runtime.evaluate',
        { expression: expressao, returnByValue: true, awaitPromise: true, userGesture: true },
        ms,
      )
      if (r.exceptionDetails)
        throw new Error(
          r.exceptionDetails.exception?.description ?? r.exceptionDetails.text ?? t('page.error'),
        )
      return r.result?.value as T
    },
    kill() {
      proc.kill()
    },
  }
}

const FILTERED_BY_THE_PAGE = new Set(['worker'])

const INTERCEPT = [
  { urlPattern: '*', requestStage: 'Request' },
  { urlPattern: '*', requestStage: 'Response' },
]

function nextAddress(p: NonNullable<Resposta['params']>) {
  const url = p.request?.url ?? ''
  const status = p.responseStatusCode ?? 0
  const location = p.responseHeaders?.find((h) => h.name.toLowerCase() === 'location')?.value
  return status >= 300 && status < 400 && location ? new URL(location, url).toString() : url
}

const JS_ACHA = `
const visivel = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
const rotulo = (el) => (el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].innerText)
  || el.placeholder || el.innerText || (['button', 'submit', 'reset'].includes(el.type) ? el.value : '') || el.name || el.title || '').trim().replace(/\\s+/g, ' ')
const acha = (alvo, seletor) => {
  try { const el = document.querySelector(alvo); if (el) return el } catch {}
  const quer = alvo.trim().toLowerCase()
  const els = [...document.querySelectorAll(seletor)].filter(visivel)
  return els.find((el) => rotulo(el).toLowerCase() === quer) || els.find((el) => rotulo(el).toLowerCase().includes(quer))
}
`

export const JS_LER = `(() => {
${JS_ACHA}
  return {
    url: location.href,
    titulo: document.title,
    texto: (document.body ? document.body.innerText : '').slice(0, 15000),
    links: [...document.links].filter(visivel).slice(0, 80)
      .map((a) => ({ texto: rotulo(a).slice(0, 80), href: a.href })),
    campos: [...document.querySelectorAll('input:not([type=hidden]), textarea, select, button, [role=button]')]
      .filter(visivel).slice(0, 60)
      .map((el) => ({ tipo: el.type || el.tagName.toLowerCase(), nome: el.name || el.id || '', rotulo: rotulo(el).slice(0, 80), valor: ['text', 'search', 'email', 'tel', 'url', 'number'].includes(el.type) ? String(el.value || '').slice(0, 200) : '' })),
  }
})()`

export const jsClicar = (alvo: string) => `(() => {
${JS_ACHA}
  const el = acha(${JSON.stringify(alvo)}, 'a, button, [role=button], [role=link], [role=tab], [role=menuitem], input[type=submit], input[type=button], input[type=checkbox], input[type=radio], label, summary')
  if (!el) throw new Error(${JSON.stringify(t('page.clickableNotFound'))} + ${JSON.stringify(JSON.stringify(alvo))})
  el.scrollIntoView({ block: 'center' })
  el.click()
  return rotulo(el).slice(0, 80) || el.tagName.toLowerCase()
})()`

export const jsPreencher = (
  alvo: string,
  texto: string,
  enviar: boolean,
  tipo?: 'senha' | 'usuario',
  site?: string,
) => `(() => {
${JS_ACHA}
  const site = ${JSON.stringify(site ?? '')}
  if (site && !(location.hostname === site || location.hostname.endsWith('.' + site)))
    throw new Error(${JSON.stringify(t('page.vaultSite'))})
  const el = acha(${JSON.stringify(alvo)}, 'input:not([type=hidden]), textarea, select, [contenteditable=true]')
  if (!el) throw new Error(${JSON.stringify(t('page.fieldNotFound'))} + ${JSON.stringify(JSON.stringify(alvo))})
  const ehSenha = el instanceof HTMLInputElement && el.type === 'password'
  if (${JSON.stringify(tipo ?? '')} && (!(el instanceof HTMLInputElement) || el.isContentEditable))
    throw new Error(${JSON.stringify(t('page.vaultFieldKind'))})
  if (${JSON.stringify(tipo ?? '')} === 'senha' && !ehSenha) throw new Error(${JSON.stringify(t('page.passwordOnly'))})
  if (${JSON.stringify(tipo ?? '')} === 'usuario' && ehSenha) throw new Error(${JSON.stringify(t('page.userNotInPassword'))})
  el.scrollIntoView({ block: 'center' })
  el.focus()
  if (el.isContentEditable) el.innerText = ${JSON.stringify(texto)}
  else {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype
      : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(texto)})
  }
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  if (${enviar ? 'true' : 'false'}) {
    if (el.form && el.form.requestSubmit) el.form.requestSubmit()
    else el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  }
  return rotulo(el).slice(0, 80) || el.name || el.tagName.toLowerCase()
})()`

export async function naPagina(nav: Navegador, a: AcaoPagina): Promise<{ feito: string; pagina: Pagina }> {
  let feito = ''
  if (a.acao === 'clicar') feito = `Cliquei em "${await nav.avalia<string>(jsClicar(a.alvo))}".`
  if (a.acao === 'preencher') {
    const campo = await nav.avalia<string>(jsPreencher(a.alvo, a.texto, Boolean(a.enviar), a.campo, a.site))
    feito = `Preenchi "${campo}"${a.enviar ? ' e enviei' : ''}.`
  }
  if (a.acao !== 'ler') await Bun.sleep(900)
  let pagina: Pagina
  try {
    pagina = await nav.avalia<Pagina>(JS_LER)
  } catch {
    await Bun.sleep(1200)
    pagina = await nav.avalia<Pagina>(JS_LER)
  }
  return { feito, pagina }
}

export function argsSemTela(perfil: string, url: string, largura: number, altura: number, root = false) {
  return [
    '--headless=new',
    `--user-data-dir=${perfil}`,
    `--window-size=${largura},${altura}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--password-store=basic',
    '--use-mock-keychain',
    '--disable-background-networking',
    '--disable-component-update',
    ...(root ? ['--no-sandbox'] : []),
    url,
  ]
}

export interface MouseNaPagina {
  acao: string
  x?: number | undefined
  y?: number | undefined
  ate?: { x: number; y: number } | undefined
  direcao?: string | undefined
  quantidade?: number | undefined
}

type Comando = { metodo: string; params: Record<string, unknown> }

export function eventosDoMouse(o: MouseNaPagina): Comando[] {
  const x = Math.round(o.x ?? 0)
  const y = Math.round(o.y ?? 0)
  const ev = (type: string, extra: Record<string, unknown> = {}, em = { x, y }): Comando => ({
    metodo: 'Input.dispatchMouseEvent',
    params: { type, x: em.x, y: em.y, ...extra },
  })
  const clique = (button: string, clickCount: number) => [
    ev('mousePressed', { button, clickCount, buttons: button === 'left' ? 1 : 2 }),
    ev('mouseReleased', { button, clickCount }),
  ]
  if (o.acao === 'mover') return [ev('mouseMoved')]
  if (o.acao === 'clicar') return [ev('mouseMoved'), ...clique('left', 1)]
  if (o.acao === 'duplo') return [ev('mouseMoved'), ...clique('left', 1), ...clique('left', 2)]
  if (o.acao === 'direito') return [ev('mouseMoved'), ...clique('right', 1)]
  if (o.acao === 'arrastar' && o.ate) {
    const fim = { x: Math.round(o.ate.x), y: Math.round(o.ate.y) }
    return [
      ev('mouseMoved'),
      ev('mousePressed', { button: 'left', clickCount: 1, buttons: 1 }),
      ev('mouseMoved', { button: 'left', buttons: 1 }, fim),
      ev('mouseReleased', { button: 'left', clickCount: 1 }, fim),
    ]
  }
  if (o.acao === 'rolar') {
    const passo = 100 * Math.min(30, Math.max(1, o.quantidade ?? 5))
    const d = o.direcao ?? 'baixo'
    return [
      ev('mouseWheel', {
        deltaX: d === 'direita' ? passo : d === 'esquerda' ? -passo : 0,
        deltaY: d === 'baixo' ? passo : d === 'cima' ? -passo : 0,
      }),
    ]
  }
  throw new Error(t('mouse.unknown', { acao: o.acao }))
}

const TECLAS_COM_NOME_DO_XDOTOOL: Record<
  string,
  { key: string; code: string; keyCode: number; texto?: string }
> = {
  return: { key: 'Enter', code: 'Enter', keyCode: 13, texto: '\r' },
  enter: { key: 'Enter', code: 'Enter', keyCode: 13, texto: '\r' },
  tab: { key: 'Tab', code: 'Tab', keyCode: 9 },
  escape: { key: 'Escape', code: 'Escape', keyCode: 27 },
  esc: { key: 'Escape', code: 'Escape', keyCode: 27 },
  backspace: { key: 'Backspace', code: 'Backspace', keyCode: 8 },
  delete: { key: 'Delete', code: 'Delete', keyCode: 46 },
  up: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  down: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  left: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  right: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  home: { key: 'Home', code: 'Home', keyCode: 36 },
  end: { key: 'End', code: 'End', keyCode: 35 },
  page_up: { key: 'PageUp', code: 'PageUp', keyCode: 33 },
  page_down: { key: 'PageDown', code: 'PageDown', keyCode: 34 },
  space: { key: ' ', code: 'Space', keyCode: 32, texto: ' ' },
}
const MODIFICADORES: Record<string, number> = {
  alt: 1,
  ctrl: 2,
  control: 2,
  super: 4,
  meta: 4,
  cmd: 4,
  shift: 8,
}

export function eventosDoTeclado(teclas: string): Comando[] {
  const saida: Comando[] = []
  for (const combo of teclas.split(/\s+/).filter(Boolean)) {
    const partes = combo.split('+')
    const nome = (partes.pop() ?? '').toLowerCase()
    let modifiers = 0
    for (const m of partes) {
      const v = MODIFICADORES[m.toLowerCase()]
      if (v === undefined) throw new Error(t('key.unknown', { combo }))
      modifiers |= v
    }
    const tecla =
      TECLAS_COM_NOME_DO_XDOTOOL[nome] ??
      (/^[a-z0-9]$/.test(nome)
        ? {
            key: nome,
            code: /\d/.test(nome) ? `Digit${nome}` : `Key${nome.toUpperCase()}`,
            keyCode: nome.toUpperCase().charCodeAt(0),
            texto: nome,
          }
        : undefined)
    if (!tecla) throw new Error(t('key.unknown', { combo }))
    const comum = { key: tecla.key, code: tecla.code, windowsVirtualKeyCode: tecla.keyCode, modifiers }
    const texto = tecla.texto && !(modifiers & ~8) ? { text: tecla.texto } : {}
    saida.push(
      { metodo: 'Input.dispatchKeyEvent', params: { type: 'keyDown', ...comum, ...texto } },
      { metodo: 'Input.dispatchKeyEvent', params: { type: 'keyUp', ...comum } },
    )
  }
  return saida
}
