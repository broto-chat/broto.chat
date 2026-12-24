import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import type { MapFunction, PilotStep, PilotTarget } from '@broto/types/contract'
import { type Cdp, findChrome, openChrome, routeAddress } from './explorer'

export interface BrowserOptions {
  endereco: string
  raiz?: string
  antesDeAbrir?: string
  chrome?: string
  semSandbox?: boolean
}

export interface PilotedStep {
  passo: string
  ok: boolean
  ms: number
  erro?: string
  retrato?: string
}

export interface PilotingResult {
  funcao: string
  ok: boolean
  comoChegar: string[]
  passos: PilotedStep[]
  efeito: { oQue: string; ok: boolean; faltou: string[] }
  retratos: string[]
  erros: string[]
}

export interface PerformanceOptions extends BrowserOptions {
  rodadas: number
  abertura: { rota: string; pronta: PilotTarget }
  conversaLonga: { rota: string; campo: PilotTarget; teclas: number }
}

export interface PerformanceRound {
  aberturaMs: number
  digitacaoMs: number
  digitacaoP90Ms: number
  memoriaJsBytes: number
}

const WIDTH = 1440
const HEIGHT = 900
const STILL_MS = 300
const SETTLE_MAX_MS = 6_000
const WAIT_CHANGE_MS = 100
const WAIT_TARGET_MS = 6_000

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export const addressBase = (o: BrowserOptions) =>
  /^[a-z]+:\/\//.test(o.endereco)
    ? o.endereco
    : `file://${isAbsolute(o.endereco) ? o.endereco : join(o.raiz ?? process.cwd(), o.endereco)}`

export const describeStep = (p: PilotStep): string => {
  if ('clicar' in p) return `click ${describeTarget(p.clicar)}`
  if ('digitar' in p) return `type "${p.digitar}" in ${describeTarget(p.em)}`
  if ('tecla' in p) return `press ${p.tecla}`
  if ('esperar' in p) return `wait for ${describeTarget(p.esperar)}`
  return `screenshot ${p.retrato}`
}

export const describeTarget = (a: PilotTarget): string => {
  if ('papel' in a) return a.nome ? `${a.papel} "${a.nome}"` : a.papel
  if ('rotulo' in a) return `label "${a.rotulo}"`
  if ('acao' in a) return `data-acao "${a.acao}"`
  return `text "${a.texto}"`
}

const FIND = `(alvo) => {
  const limpa = (t) => String(t || '').replace(/\\s+/g, ' ').trim().toLowerCase()
  const visivel = (el) => {
    const r = el.getBoundingClientRect()
    const s = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'
  }
  const PAPEIS = {
    button: 'button, [role=button], input[type=button], input[type=submit]',
    link: 'a[href], [role=link]',
    tab: '[role=tab]',
    textbox: 'textarea, input:not([type]), input[type=text], input[type=search], input[type=email], [contenteditable=true], [role=textbox]',
    heading: 'h1, h2, h3, h4, h5, h6, [role=heading]',
    checkbox: '[role=checkbox], [role=switch], input[type=checkbox]',
    menuitem: '[role=menuitem]',
    option: '[role=option]',
  }
  const rotulos = (el) => {
    const l = [el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.title]
    if (el.id) for (const lab of document.querySelectorAll('label[for="' + CSS.escape(el.id) + '"]')) l.push(lab.innerText)
    const pai = el.closest('label')
    if (pai) l.push(pai.innerText)
    return l.map(limpa).filter(Boolean)
  }
  const melhor = (els, namesOf, procurado) => {
    const p = limpa(procurado)
    const vis = els.filter(visivel)
    if (!p) return vis[0] || null
    for (const casa of [(n) => n === p, (n) => n.startsWith(p), (n) => n.includes(p)]) {
      const achado = vis.find((el) => namesOf(el).some(casa))
      if (achado) return achado
    }
    return null
  }
  let el = null
  if (alvo.papel)
    el = melhor([...document.querySelectorAll(PAPEIS[alvo.papel] || '[role=' + alvo.papel + ']')], (x) => [...rotulos(x), limpa(x.innerText)].filter(Boolean), alvo.nome)
  else if (alvo.acao)
    el = [...document.querySelectorAll('[data-acao]')].filter(visivel).find((x) => x.getAttribute('data-acao') === alvo.acao) || null
  else if (alvo.rotulo)
    el = melhor([...document.querySelectorAll('[aria-label], [placeholder], [title], input, textarea, select')], rotulos, alvo.rotulo)
  else {
    const pais = new Set()
    const andador = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = andador.nextNode(); n; n = andador.nextNode()) {
      const pai = n.parentElement
      if (pai && limpa(n.nodeValue) && !['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(pai.tagName)) pais.add(pai)
    }
    el = melhor([...pais], (x) => [limpa(x.innerText)], alvo.texto)
  }
  return el
}`

const inPilot = (target: PilotTarget) => `(() => {
  for (const x of document.querySelectorAll('[data-piloto]')) x.removeAttribute('data-piloto')
  const el = (${FIND})(${JSON.stringify(target)})
  if (!el) return null
  el.setAttribute('data-piloto', '1')
  el.scrollIntoView({ block: 'center', inline: 'center' })
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
})()`

const SETTLE = `new Promise((ok) => {
  const inicio = performance.now()
  let quieto = 0
  const fim = () => {
    obs.disconnect()
    clearTimeout(quieto)
    clearTimeout(limite)
    ok(performance.now() - inicio)
  }
  const espera = () => {
    clearTimeout(quieto)
    quieto = setTimeout(() => (document.readyState === 'complete' ? fim() : espera()), ${STILL_MS})
  }
  const obs = new MutationObserver(espera)
  const limite = setTimeout(fim, ${SETTLE_MAX_MS})
  document.fonts.ready.then(() => {
    obs.observe(document, { subtree: true, childList: true, characterData: true })
    espera()
  })
})`

const OBSERVE_READY = (target: PilotTarget) => `(() => {
  const acha = ${FIND}
  const alvo = ${JSON.stringify(target)}
  const confere = () => {
    if (window.__brotoPronta || !document.body || !acha(alvo)) return
    window.__brotoPronta = performance.now()
    obs.disconnect()
    dispatchEvent(new Event('broto:pronta'))
  }
  const obs = new MutationObserver(confere)
  obs.observe(document, { subtree: true, childList: true, characterData: true, attributes: true })
  confere()
})()`

const WAIT_CHANGE = `new Promise((ok) => {
  const obs = new MutationObserver(() => {
    obs.disconnect()
    clearTimeout(t)
    ok(true)
  })
  const t = setTimeout(() => {
    obs.disconnect()
    ok(false)
  }, ${WAIT_CHANGE_MS})
  obs.observe(document, { subtree: true, childList: true, characterData: true, attributes: true })
})`

const MEASURE_KEYS = `(() => {
  window.__brotoTeclas = []
  let t0 = 0
  addEventListener('keydown', (e) => { t0 = e.timeStamp }, true)
  addEventListener('input', () => {
    const c = new MessageChannel()
    c.port1.onmessage = () => {
      document.documentElement.getBoundingClientRect()
      window.__brotoTeclas.push(performance.now() - t0)
    }
    c.port2.postMessage(null)
  })
})()`

async function evaluate<T>(cdp: Cdp, expression: string, waitPromise = false): Promise<T> {
  const r = await cdp.send<{ result: { value?: T }; exceptionDetails?: { text?: string } }>(
    'Runtime.evaluate',
    {
      expression: expression,
      returnByValue: true,
      awaitPromise: waitPromise,
    },
  )
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text ?? 'error in the page script')
  return r.result.value as T
}

export const settle = (cdp: Cdp) => evaluate<number>(cdp, SETTLE, true)

export async function findTarget(cdp: Cdp, target: PilotTarget, ms = WAIT_TARGET_MS) {
  const end = Date.now() + ms
  for (;;) {
    const point = await evaluate<{ x: number; y: number } | null>(cdp, inPilot(target))
    if (point || Date.now() >= end) return point
    await evaluate(cdp, WAIT_CHANGE, true)
  }
}

async function click(cdp: Cdp, point: { x: number; y: number }) {
  const base = { x: point.x, y: point.y, button: 'left', clickCount: 1 }
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...base })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...base })
}

const KEY_CODE: Record<string, number> = { Enter: 13, Escape: 27, Tab: 9, ArrowDown: 40, ArrowUp: 38 }

async function press(cdp: Cdp, key: string) {
  const code = KEY_CODE[key] ?? 0
  const text = key === 'Enter' ? '\r' : undefined
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: key,
    code: key,
    windowsVirtualKeyCode: code,
    ...(text ? { text: text } : {}),
  })
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: key,
    code: key,
    windowsVirtualKeyCode: code,
  })
}

async function type(cdp: Cdp, text: string) {
  for (const ch of text) {
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch, unmodifiedText: ch })
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch })
  }
}

async function preparePage(cdp: Cdp, o: BrowserOptions, scripts: string[] = []) {
  await Promise.all([cdp.send('Page.enable'), cdp.send('Runtime.enable')])
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: WIDTH,
    height: HEIGHT,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [
      { name: 'prefers-color-scheme', value: 'light' },
      { name: 'prefers-reduced-motion', value: 'reduce' },
    ],
  })
  if (o.antesDeAbrir) await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: o.antesDeAbrir })
  const ids: string[] = []
  for (const s of scripts)
    ids.push(
      (await cdp.send<{ identifier: string }>('Page.addScriptToEvaluateOnNewDocument', { source: s }))
        .identifier,
    )
  return ids
}

async function navigate(cdp: Cdp, url: string) {
  const white = cdp.next('Page.loadEventFired', 5_000)
  await cdp.send('Page.navigate', { url: 'about:blank' })
  await white
  const loaded = cdp.next('Page.loadEventFired', 15_000)
  const nav = await cdp.send<{ errorText?: string }>('Page.navigate', { url })
  if (nav.errorText) throw new Error(`did not open ${url}: ${nav.errorText}`)
  await loaded
}

function mergeErrors(cdp: Cdp, list: string[]) {
  cdp.inIn('Runtime.exceptionThrown', (p) => {
    const d = p.exceptionDetails as { text?: string; exception?: { description?: string } }
    list.push(`exception: ${(d.exception?.description ?? d.text ?? '').split('\n')[0]}`)
  })
  cdp.inIn('Runtime.consoleAPICalled', (p) => {
    if (p.type !== 'error') return
    const args = (p.args as { value?: unknown; description?: string }[]) ?? []
    list.push(
      `console: ${args
        .map((a) => String(a.value ?? a.description ?? ''))
        .join(' ')
        .slice(0, 300)}`,
    )
  })
}

async function snapshot(cdp: Cdp, file: string) {
  const { data } = await cdp.send<{ data: string }>('Page.captureScreenshot', { format: 'png' })
  writeFileSync(file, Buffer.from(data, 'base64'))
  return file
}

export const currentRoute = (href: string, pageRoute?: string | null) => {
  const path = pageRoute || new URL(href).pathname || '/'
  return path.replace(/^\/w\/[^/]+/, '').split('?')[0] || '/'
}

export async function drive(
  o: BrowserOptions & { funcao: MapFunction; saida: string },
): Promise<PilotingResult> {
  const pilot = o.funcao.pilotagem
  if (!pilot) throw new Error(`the function ${o.funcao.id} has no piloting in the map`)
  mkdirSync(o.saida, { recursive: true })
  for (const old of readdirSync(o.saida))
    if (new RegExp(`^${o.funcao.id}-\\d{2}-[a-z0-9-]+\\.png$`).test(old)) rmSync(join(o.saida, old))
  const base = addressBase(o)
  const { cdp, fecha } = await openChrome(findChrome(o.chrome), o.semSandbox === true)
  const errors: string[] = []
  const steps: PilotedStep[] = []
  const portraits: string[] = []
  const portraitName = (name: string) =>
    join(o.saida, `${o.funcao.id}-${String(portraits.length + 1).padStart(2, '0')}-${name}.png`)
  let effect = { oQue: pilot.efeito.oQue, ok: false, faltou: [] as string[] }
  try {
    mergeErrors(cdp, errors)
    await preparePage(cdp, o)
    await navigate(cdp, routeAddress(base, pilot.partida ?? '/'))
    await settle(cdp)
    for (const p of pilot.passos) {
      const start = Date.now()
      const step = describeStep(p)
      try {
        if ('retrato' in p) {
          portraits.push(await snapshot(cdp, portraitName(p.retrato)))
          steps.push({ passo: step, ok: true, ms: Date.now() - start, retrato: portraits.at(-1) as string })
          continue
        }
        if ('tecla' in p) await press(cdp, p.tecla)
        else {
          const target = 'clicar' in p ? p.clicar : 'digitar' in p ? p.em : p.esperar
          const point = await findTarget(cdp, target)
          if (!point) throw new Error(`could not find ${describeTarget(target)}`)
          if ('clicar' in p) await click(cdp, point)
          if ('digitar' in p) {
            await click(cdp, point)
            await type(cdp, p.digitar)
          }
        }
        await settle(cdp)
        steps.push({ passo: step, ok: true, ms: Date.now() - start })
      } catch (e) {
        const file = await snapshot(cdp, portraitName('falhou'))
        portraits.push(file)
        steps.push({
          passo: step,
          ok: false,
          ms: Date.now() - start,
          erro: (e as Error).message,
          retrato: file,
        })
        break
      }
    }
    if (steps.every((p) => p.ok)) {
      const missed: string[] = []
      if (pilot.efeito.rota) {
        const where = await evaluate<{ href: string; rota: string | null }>(
          cdp,
          '({ href: location.href, rota: document.documentElement.dataset.rota ?? null })',
        )
        const now = currentRoute(where.href, where.rota)
        if (now !== pilot.efeito.rota) missed.push(`route ${pilot.efeito.rota} (it is at ${now})`)
      }
      for (const a of pilot.efeito.ver ?? []) if (!(await findTarget(cdp, a))) missed.push(describeTarget(a))
      portraits.push(await snapshot(cdp, portraitName('fim')))
      effect = { oQue: pilot.efeito.oQue, ok: !missed.length, faltou: missed }
    }
  } finally {
    await fecha()
  }
  const ok = steps.every((p) => p.ok) && effect.ok && !errors.length
  return {
    funcao: o.funcao.id,
    ok,
    comoChegar: pilot.comoChegar,
    passos: steps,
    efeito: effect,
    retratos: portraits,
    erros: [...new Set(errors)],
  }
}

const PHRASE = 'checking the field latency in a long conversation '

export async function measureRound(o: PerformanceOptions): Promise<PerformanceRound> {
  const base = addressBase(o)
  const { cdp, fecha } = await openChrome(findChrome(o.chrome), o.semSandbox === true)
  try {
    const observeReady = await preparePage(cdp, o, [OBSERVE_READY(o.abertura.pronta)])
    await navigate(cdp, routeAddress(base, o.abertura.rota))
    const openingMs = await evaluate<number | null>(
      cdp,
      `new Promise((ok) => {
        if (window.__brotoPronta) return ok(window.__brotoPronta)
        const t = setTimeout(() => ok(null), ${WAIT_TARGET_MS * 2})
        addEventListener('broto:pronta', () => { clearTimeout(t); ok(window.__brotoPronta) }, { once: true })
      })`,
      true,
    )
    if (openingMs === null)
      throw new Error(
        `the screen ${o.abertura.rota} did not become ready: ${describeTarget(o.abertura.pronta)}`,
      )
    for (const identifier of observeReady)
      await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier })
    await navigate(cdp, routeAddress(base, o.conversaLonga.rota))
    const field = await findTarget(cdp, o.conversaLonga.campo)
    if (!field) throw new Error(`could not find the field ${describeTarget(o.conversaLonga.campo)}`)
    await settle(cdp)
    await cdp.send('HeapProfiler.collectGarbage')
    await cdp.send('HeapProfiler.collectGarbage')
    const { usedSize } = await cdp.send<{ usedSize: number }>('Runtime.getHeapUsage')
    await click(cdp, field)
    await evaluate(cdp, MEASURE_KEYS)
    const letters = [...PHRASE.repeat(Math.ceil(o.conversaLonga.teclas / PHRASE.length))].slice(
      0,
      o.conversaLonga.teclas,
    )
    for (const [i, ch] of letters.entries()) {
      await type(cdp, ch)
      for (let t = 0; t < 200 && (await evaluate<number>(cdp, 'window.__brotoTeclas.length')) <= i; t++)
        await wait(5)
    }
    const times = await evaluate<number[]>(cdp, 'window.__brotoTeclas')
    if (times.length < letters.length)
      throw new Error(`the field only registered ${times.length} of ${letters.length} keys`)
    const sorted = [...times].sort((a, b) => a - b)
    const inIn = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] as number
    return {
      aberturaMs: openingMs,
      digitacaoMs: inIn(0.5),
      digitacaoP90Ms: inIn(0.9),
      memoriaJsBytes: usedSize,
    }
  } finally {
    await fecha()
  }
}

export async function measurePerformance(o: PerformanceOptions): Promise<PerformanceRound[]> {
  const rounds: PerformanceRound[] = []
  for (let i = 0; i < o.rodadas; i++) rounds.push(await measureRound(o))
  return rounds
}
