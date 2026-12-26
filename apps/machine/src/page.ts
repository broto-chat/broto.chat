import { spawn } from 'node:child_process'
import type { EventEmitter } from 'node:events'
import { PAGE_LABEL_CHARS, PAGE_TEXT_CHARS, PAGE_VALUE_CHARS } from '@broto/types'
import { t } from './i18n'
import type { Allows } from './networkFilter'

export type PageAction =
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

export interface Page {
  url: string
  titulo: string
  texto: string
  links: { texto: string; href: string }[]
  campos: { tipo: string; nome: string; rotulo: string; valor?: string }[]
  naTela?: string[]
  naTelaCortada?: boolean
  naTelaIlegivel?: boolean
}

export interface Browser {
  aberto: boolean
  abre(url: string): Promise<void>
  avalia<T>(expression: string, ms?: number): Promise<T>
  naAba<T>(method: string, params?: object, ms?: number): Promise<T>
  kill(): void
}

type ResponseRecord = {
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

export function launchBrowser(
  bin: string,
  args: string[],
  env?: Record<string, string | undefined>,
  allows?: Allows,
): Browser {
  if (args.some((a) => a.startsWith('--remote-debugging-port') || a.startsWith('--remote-debugging-address')))
    throw new Error(t('browser.debugPort'))
  const first = allows ? args.filter((a) => /^https?:/i.test(a)) : []
  const launch = args.map((a) => (first.includes(a) ? 'about:blank' : a))
  const proc = spawn(bin, [...ARGS_DEPURACAO, ...launch], {
    stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
    ...(env ? { env: env as NodeJS.ProcessEnv } : {}),
  })
  const enter = proc.stdio[3] as NodeJS.WritableStream
  const exit = proc.stdio[4] as NodeJS.ReadableStream
  let open = true
  let lastOne = ''
  let n = 0
  let rest = ''
  const wait = new Map<number, (r: ResponseRecord) => void>()
  const close = () => {
    open = false
    for (const f of wait.values()) f({ error: { message: t('browser.closed') } })
    wait.clear()
  }
  const ev = proc as unknown as EventEmitter
  ev.once('exit', close)
  ev.once('error', close)
  enter.on('error', () => {})
  exit.on('data', (d: Buffer) => {
    rest += d.toString('utf8')
    let i = rest.indexOf('\0')
    while (i >= 0) {
      const line = rest.slice(0, i)
      rest = rest.slice(i + 1)
      try {
        const m = JSON.parse(line) as ResponseRecord
        if (m.id !== undefined) wait.get(m.id)?.(m)
        if (m.id !== undefined) wait.delete(m.id)
        else if (allows) guard(m, allows)
      } catch {}
      i = rest.indexOf('\0')
    }
  })
  const send = <T>(method: string, params: object = {}, sessionId?: string, ms = 10_000) =>
    new Promise<T>((ok, failure) => {
      if (!open) return failure(new Error(t('browser.notOpenShort')))
      const id = ++n
      const deadline = setTimeout(() => {
        wait.delete(id)
        failure(new Error(t('page.timeout')))
      }, ms)
      wait.set(id, (r) => {
        clearTimeout(deadline)
        if (r.error) failure(new Error(r.error.message))
        else ok(r.result as T)
      })
      enter.write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`)
    })
  const autoAttach = (sessionId?: string) =>
    send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, sessionId)
  const guarded = new Map<string, ReturnType<typeof Promise.withResolvers<string>>>()
  const sessionOf = (targetId: string) => {
    const known = guarded.get(targetId) ?? Promise.withResolvers<string>()
    known.promise.catch(() => {})
    guarded.set(targetId, known)
    return known
  }
  const intercepted = new Map<string, string>()
  const forget = (session: string) => {
    for (const [targetId, filtering] of intercepted) if (filtering === session) intercepted.delete(targetId)
  }
  const guard = (m: ResponseRecord, allowed: Allows) => {
    const p = m.params
    if (m.method === 'Target.detachedFromTarget' && p?.sessionId) forget(p.sessionId)
    if (m.method === 'Target.attachedToTarget' && p?.sessionId && p.targetInfo) {
      const session = p.sessionId
      const { targetId, type } = p.targetInfo
      if (intercepted.has(targetId) && !p.waitingForDebugger) return
      intercepted.set(targetId, session)
      const resume = () => {
        sessionOf(targetId).resolve(session)
        send('Runtime.runIfWaitingForDebugger', {}, session).catch(() => {})
      }
      Promise.all([send('Fetch.enable', { patterns: INTERCEPT }, session), autoAttach(session)]).then(
        resume,
        (e: Error) => {
          if (FILTERED_BY_THE_PAGE.has(type)) return resume()
          sessionOf(targetId).reject(new Error(t('browser.noFilter', { reason: e.message })))
          send('Target.closeTarget', { targetId }).catch(() => {})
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
            ? send('Fetch.continueRequest', { requestId }, m.sessionId)
            : send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }, m.sessionId),
        )
        .catch(() => {})
    }
  }
  const openTab = async (url: string) => {
    const r = await send<{ targetId: string }>('Target.createTarget', { url: allows ? 'about:blank' : url })
    lastOne = r.targetId
    if (!allows) return
    const session = await sessionOf(r.targetId).promise
    await send('Page.navigate', { url }, session, 30_000).catch(() => {})
  }
  const closeBlankTabs = async () => {
    const { targetInfos } = await send<{ targetInfos: { targetId: string; type: string; url: string }[] }>(
      'Target.getTargets',
    )
    for (const { targetId, type, url } of targetInfos)
      if (type === 'page' && url === 'about:blank' && targetId !== lastOne)
        await send('Target.closeTarget', { targetId })
  }
  const ready = allows
    ? autoAttach().then(async () => {
        for (const url of first) await openTab(url)
        if (first.length) await closeBlankTabs()
      })
    : Promise.resolve()
  ready.catch(() => proc.kill())
  const inTab = async <T>(method: string, params: object = {}, ms = 10_000): Promise<T> => {
    await ready
    const { targetInfos } = await send<{ targetInfos: { targetId: string; type: string }[] }>(
      'Target.getTargets',
    )
    const pages = targetInfos.filter((t) => t.type === 'page')
    const tab = pages.find((t) => t.targetId === lastOne) ?? pages.at(-1)
    if (!tab) throw new Error(t('browser.noTab'))
    const { sessionId } = await send<{ sessionId: string }>('Target.attachToTarget', {
      targetId: tab.targetId,
      flatten: true,
    })
    try {
      return await send<T>(method, params, sessionId, ms)
    } finally {
      send('Target.detachFromTarget', { sessionId }).catch(() => {})
    }
  }
  return {
    get aberto() {
      return open
    },
    async abre(url) {
      await ready
      await openTab(url)
    },
    naAba: inTab,
    async avalia<T>(expression: string, ms = 10_000) {
      const r = await inTab<{
        result?: { value?: unknown }
        exceptionDetails?: { text?: string; exception?: { description?: string } }
      }>(
        'Runtime.evaluate',
        { expression: expression, returnByValue: true, awaitPromise: true, userGesture: true },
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

function nextAddress(p: NonNullable<ResponseRecord['params']>) {
  const url = p.request?.url ?? ''
  const status = p.responseStatusCode ?? 0
  const location = p.responseHeaders?.find((h) => h.name.toLowerCase() === 'location')?.value
  return status >= 300 && status < 400 && location ? new URL(location, url).toString() : url
}

const JS_FIND = `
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

const MAX_SCREEN_CHECK_CHARS = 1_000_000

export const JS_READ = `(() => {
${JS_FIND}
  const naTela = []
  let sobra = ${MAX_SCREEN_CHECK_CHARS}
  let naTelaCortada = false
  let naTelaIlegivel = false
  const guarda = (t) => {
    if (t.length > sobra) naTelaCortada = true
    else if (t) { naTela.push(t); sobra -= t.length }
  }
  const aparece = (el) => {
    const r = el.getBoundingClientRect()
    return r.width >= 8 && r.height >= 8 && getComputedStyle(el).visibility !== 'hidden'
  }
  const percorre = (raiz) => {
    for (const el of raiz.querySelectorAll('input:not([type=hidden]):not([type=password]), textarea, select'))
      if (visivel(el)) guarda(String(el.value || ''))
    for (const el of raiz.querySelectorAll('*')) {
      if (el.shadowRoot) {
        for (const filho of el.shadowRoot.childNodes)
          if (filho.nodeType === 3 || (filho.nodeType === 1 && filho.localName !== 'style' && filho.localName !== 'script'))
            guarda(String(filho.innerText ?? filho.textContent ?? ''))
        percorre(el.shadowRoot)
      }
      if (['iframe', 'frame', 'object', 'embed'].includes(el.localName)) le(el)
    }
  }
  const le = (quadro) => {
    let dentro = null
    try {
      dentro = quadro.contentDocument
    } catch {}
    if (!dentro) {
      if (aparece(quadro)) naTelaIlegivel = true
      return
    }
    const corpo = dentro.body || dentro.documentElement
    guarda(corpo ? String(corpo.innerText ?? corpo.textContent ?? '') : '')
    percorre(dentro)
  }
  guarda(document.body ? document.body.innerText : '')
  percorre(document)
  return {
    url: location.href,
    titulo: document.title,
    texto: (document.body ? document.body.innerText : '').slice(0, ${PAGE_TEXT_CHARS}),
    links: [...document.links].filter(visivel).slice(0, 80)
      .map((a) => ({ texto: rotulo(a).slice(0, ${PAGE_LABEL_CHARS}), href: a.href })),
    campos: [...document.querySelectorAll('input:not([type=hidden]), textarea, select, button, [role=button]')]
      .filter(visivel).slice(0, 60)
      .map((el) => ({ tipo: el.type || el.tagName.toLowerCase(), nome: el.name || el.id || '', rotulo: rotulo(el).slice(0, ${PAGE_LABEL_CHARS}), valor: ['text', 'search', 'email', 'tel', 'url', 'number'].includes(el.type) ? String(el.value || '').slice(0, ${PAGE_VALUE_CHARS}) : '' })),
    naTela,
    naTelaCortada,
    naTelaIlegivel,
  }
})()`

export const jsClick = (target: string) => `(() => {
${JS_FIND}
  const el = acha(${JSON.stringify(target)}, 'a, button, [role=button], [role=link], [role=tab], [role=menuitem], input[type=submit], input[type=button], input[type=checkbox], input[type=radio], label, summary')
  if (!el) throw new Error(${JSON.stringify(t('page.clickableNotFound'))} + ${JSON.stringify(JSON.stringify(target))})
  el.scrollIntoView({ block: 'center' })
  el.click()
  return rotulo(el).slice(0, ${PAGE_LABEL_CHARS}) || el.tagName.toLowerCase()
})()`

export const jsPreencher = (
  target: string,
  text: string,
  send: boolean,
  type?: 'senha' | 'usuario',
  site?: string,
) => `(() => {
${JS_FIND}
  const site = ${JSON.stringify(site ?? '')}
  if (site && !(location.hostname === site || location.hostname.endsWith('.' + site)))
    throw new Error(${JSON.stringify(t('page.vaultSite'))})
  const el = acha(${JSON.stringify(target)}, 'input:not([type=hidden]), textarea, select, [contenteditable=true]')
  if (!el) throw new Error(${JSON.stringify(t('page.fieldNotFound'))} + ${JSON.stringify(JSON.stringify(target))})
  const ehSenha = el instanceof HTMLInputElement && el.type === 'password'
  if (${JSON.stringify(type ?? '')} && (!(el instanceof HTMLInputElement) || el.isContentEditable))
    throw new Error(${JSON.stringify(t('page.vaultFieldKind'))})
  if (${JSON.stringify(type ?? '')} === 'senha' && !ehSenha) throw new Error(${JSON.stringify(t('page.passwordOnly'))})
  if (${JSON.stringify(type ?? '')} === 'usuario' && ehSenha) throw new Error(${JSON.stringify(t('page.userNotInPassword'))})
  el.scrollIntoView({ block: 'center' })
  el.focus()
  if (el.isContentEditable) el.innerText = ${JSON.stringify(text)}
  else {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype
      : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(text)})
  }
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  if (${send ? 'true' : 'false'}) {
    if (el.form && el.form.requestSubmit) el.form.requestSubmit()
    else el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  }
  return rotulo(el).slice(0, ${PAGE_LABEL_CHARS}) || el.name || el.tagName.toLowerCase()
})()`

export async function inPage(nav: Browser, a: PageAction): Promise<{ feito: string; pagina: Page }> {
  let done = ''
  if (a.acao === 'clicar') done = `Cliquei em "${await nav.avalia<string>(jsClick(a.alvo))}".`
  if (a.acao === 'preencher') {
    const field = await nav.avalia<string>(jsPreencher(a.alvo, a.texto, Boolean(a.enviar), a.campo, a.site))
    done = `Preenchi "${field}"${a.enviar ? ' e enviei' : ''}.`
  }
  if (a.acao !== 'ler') await Bun.sleep(900)
  let page: Page
  try {
    page = await nav.avalia<Page>(JS_READ)
  } catch {
    await Bun.sleep(1200)
    page = await nav.avalia<Page>(JS_READ)
  }
  return { feito: done, pagina: page }
}

export function argsWithoutScreen(profile: string, url: string, width: number, height: number, root = false) {
  return [
    '--headless=new',
    `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`,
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

export interface PageMouse {
  acao: string
  x?: number | undefined
  y?: number | undefined
  ate?: { x: number; y: number } | undefined
  direcao?: string | undefined
  quantidade?: number | undefined
}

type Command = { metodo: string; params: Record<string, unknown> }

export function mouseEvents(o: PageMouse): Command[] {
  const x = Math.round(o.x ?? 0)
  const y = Math.round(o.y ?? 0)
  const ev = (type: string, extra: Record<string, unknown> = {}, at = { x, y }): Command => ({
    metodo: 'Input.dispatchMouseEvent',
    params: { type, x: at.x, y: at.y, ...extra },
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
    const end = { x: Math.round(o.ate.x), y: Math.round(o.ate.y) }
    return [
      ev('mouseMoved'),
      ev('mousePressed', { button: 'left', clickCount: 1, buttons: 1 }),
      ev('mouseMoved', { button: 'left', buttons: 1 }, end),
      ev('mouseReleased', { button: 'left', clickCount: 1 }, end),
    ]
  }
  if (o.acao === 'rolar') {
    const step = 100 * Math.min(30, Math.max(1, o.quantidade ?? 5))
    const d = o.direcao ?? 'baixo'
    return [
      ev('mouseWheel', {
        deltaX: d === 'direita' ? step : d === 'esquerda' ? -step : 0,
        deltaY: d === 'baixo' ? step : d === 'cima' ? -step : 0,
      }),
    ]
  }
  throw new Error(t('mouse.unknown', { acao: o.acao }))
}

const XDOTOOL_NAMED_KEYS: Record<string, { key: string; code: string; keyCode: number; texto?: string }> = {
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

export function keyboardEvents(keys: string): Command[] {
  const output: Command[] = []
  for (const combo of keys.split(/\s+/).filter(Boolean)) {
    const parts = combo.split('+')
    const name = (parts.pop() ?? '').toLowerCase()
    let modifiers = 0
    for (const m of parts) {
      const v = MODIFICADORES[m.toLowerCase()]
      if (v === undefined) throw new Error(t('key.unknown', { combo }))
      modifiers |= v
    }
    const key =
      XDOTOOL_NAMED_KEYS[name] ??
      (/^[a-z0-9]$/.test(name)
        ? {
            key: name,
            code: /\d/.test(name) ? `Digit${name}` : `Key${name.toUpperCase()}`,
            keyCode: name.toUpperCase().charCodeAt(0),
            texto: name,
          }
        : undefined)
    if (!key) throw new Error(t('key.unknown', { combo }))
    const common = { key: key.key, code: key.code, windowsVirtualKeyCode: key.keyCode, modifiers }
    const text = key.texto && !(modifiers & ~8) ? { text: key.texto } : {}
    output.push(
      { metodo: 'Input.dispatchKeyEvent', params: { type: 'keyDown', ...common, ...text } },
      { metodo: 'Input.dispatchKeyEvent', params: { type: 'keyUp', ...common } },
    )
  }
  return output
}
