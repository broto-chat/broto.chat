import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import type { MapFunction, PilotStep, PilotTarget } from '@broto/tipos/contract'
import { abreChrome, achaChrome, type Cdp, enderecoDaRota } from './explorador'

export interface OpcoesNavegador {
  endereco: string
  raiz?: string
  antesDeAbrir?: string
  chrome?: string
  semSandbox?: boolean
}

export interface PassoPilotado {
  passo: string
  ok: boolean
  ms: number
  erro?: string
  retrato?: string
}

export interface ResultadoPilotagem {
  funcao: string
  ok: boolean
  comoChegar: string[]
  passos: PassoPilotado[]
  efeito: { oQue: string; ok: boolean; faltou: string[] }
  retratos: string[]
  erros: string[]
}

export interface OpcoesDesempenho extends OpcoesNavegador {
  rodadas: number
  abertura: { rota: string; pronta: PilotTarget }
  conversaLonga: { rota: string; campo: PilotTarget; teclas: number }
}

export interface RodadaDesempenho {
  aberturaMs: number
  digitacaoMs: number
  digitacaoP90Ms: number
  memoriaJsBytes: number
}

const LARGURA = 1440
const ALTURA = 900
const QUIETO_MS = 300
const ASSENTA_MAX_MS = 6_000
const ESPERA_MUDANCA_MS = 100
const ESPERA_ALVO_MS = 6_000

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))

export const baseDoEndereco = (o: OpcoesNavegador) =>
  /^[a-z]+:\/\//.test(o.endereco)
    ? o.endereco
    : `file://${isAbsolute(o.endereco) ? o.endereco : join(o.raiz ?? process.cwd(), o.endereco)}`

export const descrevePasso = (p: PilotStep): string => {
  if ('clicar' in p) return `click ${descreveAlvo(p.clicar)}`
  if ('digitar' in p) return `type "${p.digitar}" in ${descreveAlvo(p.em)}`
  if ('tecla' in p) return `press ${p.tecla}`
  if ('esperar' in p) return `wait for ${descreveAlvo(p.esperar)}`
  return `screenshot ${p.retrato}`
}

export const descreveAlvo = (a: PilotTarget): string => {
  if ('papel' in a) return a.nome ? `${a.papel} "${a.nome}"` : a.papel
  if ('rotulo' in a) return `label "${a.rotulo}"`
  if ('acao' in a) return `data-acao "${a.acao}"`
  return `text "${a.texto}"`
}

const ACHA = `(alvo) => {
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

const noPiloto = (alvo: PilotTarget) => `(() => {
  for (const x of document.querySelectorAll('[data-piloto]')) x.removeAttribute('data-piloto')
  const el = (${ACHA})(${JSON.stringify(alvo)})
  if (!el) return null
  el.setAttribute('data-piloto', '1')
  el.scrollIntoView({ block: 'center', inline: 'center' })
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
})()`

const ASSENTA = `new Promise((ok) => {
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
    quieto = setTimeout(() => (document.readyState === 'complete' ? fim() : espera()), ${QUIETO_MS})
  }
  const obs = new MutationObserver(espera)
  const limite = setTimeout(fim, ${ASSENTA_MAX_MS})
  document.fonts.ready.then(() => {
    obs.observe(document, { subtree: true, childList: true, characterData: true })
    espera()
  })
})`

const OBSERVA_PRONTA = (alvo: PilotTarget) => `(() => {
  const acha = ${ACHA}
  const alvo = ${JSON.stringify(alvo)}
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

const ESPERA_MUDANCA = `new Promise((ok) => {
  const obs = new MutationObserver(() => {
    obs.disconnect()
    clearTimeout(t)
    ok(true)
  })
  const t = setTimeout(() => {
    obs.disconnect()
    ok(false)
  }, ${ESPERA_MUDANCA_MS})
  obs.observe(document, { subtree: true, childList: true, characterData: true, attributes: true })
})`

const MEDE_TECLAS = `(() => {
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

async function avalia<T>(cdp: Cdp, expressao: string, esperaPromessa = false): Promise<T> {
  const r = await cdp.envia<{ result: { value?: T }; exceptionDetails?: { text?: string } }>(
    'Runtime.evaluate',
    {
      expression: expressao,
      returnByValue: true,
      awaitPromise: esperaPromessa,
    },
  )
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text ?? 'error in the page script')
  return r.result.value as T
}

export const assenta = (cdp: Cdp) => avalia<number>(cdp, ASSENTA, true)

export async function achaAlvo(cdp: Cdp, alvo: PilotTarget, ms = ESPERA_ALVO_MS) {
  const fim = Date.now() + ms
  for (;;) {
    const ponto = await avalia<{ x: number; y: number } | null>(cdp, noPiloto(alvo))
    if (ponto || Date.now() >= fim) return ponto
    await avalia(cdp, ESPERA_MUDANCA, true)
  }
}

async function clica(cdp: Cdp, ponto: { x: number; y: number }) {
  const base = { x: ponto.x, y: ponto.y, button: 'left', clickCount: 1 }
  await cdp.envia('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ponto.x, y: ponto.y })
  await cdp.envia('Input.dispatchMouseEvent', { type: 'mousePressed', ...base })
  await cdp.envia('Input.dispatchMouseEvent', { type: 'mouseReleased', ...base })
}

const CODIGO_TECLA: Record<string, number> = { Enter: 13, Escape: 27, Tab: 9, ArrowDown: 40, ArrowUp: 38 }

async function aperta(cdp: Cdp, tecla: string) {
  const codigo = CODIGO_TECLA[tecla] ?? 0
  const texto = tecla === 'Enter' ? '\r' : undefined
  await cdp.envia('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: tecla,
    code: tecla,
    windowsVirtualKeyCode: codigo,
    ...(texto ? { text: texto } : {}),
  })
  await cdp.envia('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: tecla,
    code: tecla,
    windowsVirtualKeyCode: codigo,
  })
}

async function digita(cdp: Cdp, texto: string) {
  for (const ch of texto) {
    await cdp.envia('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch, unmodifiedText: ch })
    await cdp.envia('Input.dispatchKeyEvent', { type: 'keyUp', key: ch })
  }
}

async function preparaPagina(cdp: Cdp, o: OpcoesNavegador, scripts: string[] = []) {
  await Promise.all([cdp.envia('Page.enable'), cdp.envia('Runtime.enable')])
  await cdp.envia('Emulation.setDeviceMetricsOverride', {
    width: LARGURA,
    height: ALTURA,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await cdp.envia('Emulation.setEmulatedMedia', {
    features: [
      { name: 'prefers-color-scheme', value: 'light' },
      { name: 'prefers-reduced-motion', value: 'reduce' },
    ],
  })
  if (o.antesDeAbrir) await cdp.envia('Page.addScriptToEvaluateOnNewDocument', { source: o.antesDeAbrir })
  const ids: string[] = []
  for (const s of scripts)
    ids.push(
      (await cdp.envia<{ identifier: string }>('Page.addScriptToEvaluateOnNewDocument', { source: s }))
        .identifier,
    )
  return ids
}

async function navega(cdp: Cdp, url: string) {
  const branco = cdp.proximo('Page.loadEventFired', 5_000)
  await cdp.envia('Page.navigate', { url: 'about:blank' })
  await branco
  const carregou = cdp.proximo('Page.loadEventFired', 15_000)
  const nav = await cdp.envia<{ errorText?: string }>('Page.navigate', { url })
  if (nav.errorText) throw new Error(`did not open ${url}: ${nav.errorText}`)
  await carregou
}

function juntaErros(cdp: Cdp, lista: string[]) {
  cdp.em('Runtime.exceptionThrown', (p) => {
    const d = p.exceptionDetails as { text?: string; exception?: { description?: string } }
    lista.push(`exception: ${(d.exception?.description ?? d.text ?? '').split('\n')[0]}`)
  })
  cdp.em('Runtime.consoleAPICalled', (p) => {
    if (p.type !== 'error') return
    const args = (p.args as { value?: unknown; description?: string }[]) ?? []
    lista.push(
      `console: ${args
        .map((a) => String(a.value ?? a.description ?? ''))
        .join(' ')
        .slice(0, 300)}`,
    )
  })
}

async function retrata(cdp: Cdp, arquivo: string) {
  const { data } = await cdp.envia<{ data: string }>('Page.captureScreenshot', { format: 'png' })
  writeFileSync(arquivo, Buffer.from(data, 'base64'))
  return arquivo
}

export const rotaAtual = (href: string, rotaDaPagina?: string | null) => {
  const caminho = rotaDaPagina || new URL(href).pathname || '/'
  return caminho.replace(/^\/w\/[^/]+/, '').split('?')[0] || '/'
}

export async function pilota(
  o: OpcoesNavegador & { funcao: MapFunction; saida: string },
): Promise<ResultadoPilotagem> {
  const pil = o.funcao.pilotagem
  if (!pil) throw new Error(`the function ${o.funcao.id} has no piloting in the map`)
  mkdirSync(o.saida, { recursive: true })
  for (const velho of readdirSync(o.saida))
    if (new RegExp(`^${o.funcao.id}-\\d{2}-[a-z0-9-]+\\.png$`).test(velho)) rmSync(join(o.saida, velho))
  const base = baseDoEndereco(o)
  const { cdp, fecha } = await abreChrome(achaChrome(o.chrome), o.semSandbox === true)
  const erros: string[] = []
  const passos: PassoPilotado[] = []
  const retratos: string[] = []
  const nomeRetrato = (nome: string) =>
    join(o.saida, `${o.funcao.id}-${String(retratos.length + 1).padStart(2, '0')}-${nome}.png`)
  let efeito = { oQue: pil.efeito.oQue, ok: false, faltou: [] as string[] }
  try {
    juntaErros(cdp, erros)
    await preparaPagina(cdp, o)
    await navega(cdp, enderecoDaRota(base, pil.partida ?? '/'))
    await assenta(cdp)
    for (const p of pil.passos) {
      const inicio = Date.now()
      const passo = descrevePasso(p)
      try {
        if ('retrato' in p) {
          retratos.push(await retrata(cdp, nomeRetrato(p.retrato)))
          passos.push({ passo, ok: true, ms: Date.now() - inicio, retrato: retratos.at(-1) as string })
          continue
        }
        if ('tecla' in p) await aperta(cdp, p.tecla)
        else {
          const alvo = 'clicar' in p ? p.clicar : 'digitar' in p ? p.em : p.esperar
          const ponto = await achaAlvo(cdp, alvo)
          if (!ponto) throw new Error(`could not find ${descreveAlvo(alvo)}`)
          if ('clicar' in p) await clica(cdp, ponto)
          if ('digitar' in p) {
            await clica(cdp, ponto)
            await digita(cdp, p.digitar)
          }
        }
        await assenta(cdp)
        passos.push({ passo, ok: true, ms: Date.now() - inicio })
      } catch (e) {
        const arquivo = await retrata(cdp, nomeRetrato('falhou'))
        retratos.push(arquivo)
        passos.push({
          passo,
          ok: false,
          ms: Date.now() - inicio,
          erro: (e as Error).message,
          retrato: arquivo,
        })
        break
      }
    }
    if (passos.every((p) => p.ok)) {
      const faltou: string[] = []
      if (pil.efeito.rota) {
        const onde = await avalia<{ href: string; rota: string | null }>(
          cdp,
          '({ href: location.href, rota: document.documentElement.dataset.rota ?? null })',
        )
        const agora = rotaAtual(onde.href, onde.rota)
        if (agora !== pil.efeito.rota) faltou.push(`route ${pil.efeito.rota} (it is at ${agora})`)
      }
      for (const a of pil.efeito.ver ?? []) if (!(await achaAlvo(cdp, a))) faltou.push(descreveAlvo(a))
      retratos.push(await retrata(cdp, nomeRetrato('fim')))
      efeito = { oQue: pil.efeito.oQue, ok: !faltou.length, faltou }
    }
  } finally {
    await fecha()
  }
  const ok = passos.every((p) => p.ok) && efeito.ok && !erros.length
  return {
    funcao: o.funcao.id,
    ok,
    comoChegar: pil.comoChegar,
    passos,
    efeito,
    retratos,
    erros: [...new Set(erros)],
  }
}

const FRASE = 'checking the field latency in a long conversation '

export async function medeRodada(o: OpcoesDesempenho): Promise<RodadaDesempenho> {
  const base = baseDoEndereco(o)
  const { cdp, fecha } = await abreChrome(achaChrome(o.chrome), o.semSandbox === true)
  try {
    const observaPronta = await preparaPagina(cdp, o, [OBSERVA_PRONTA(o.abertura.pronta)])
    await navega(cdp, enderecoDaRota(base, o.abertura.rota))
    const aberturaMs = await avalia<number | null>(
      cdp,
      `new Promise((ok) => {
        if (window.__brotoPronta) return ok(window.__brotoPronta)
        const t = setTimeout(() => ok(null), ${ESPERA_ALVO_MS * 2})
        addEventListener('broto:pronta', () => { clearTimeout(t); ok(window.__brotoPronta) }, { once: true })
      })`,
      true,
    )
    if (aberturaMs === null)
      throw new Error(
        `the screen ${o.abertura.rota} did not become ready: ${descreveAlvo(o.abertura.pronta)}`,
      )
    for (const identifier of observaPronta)
      await cdp.envia('Page.removeScriptToEvaluateOnNewDocument', { identifier })
    await navega(cdp, enderecoDaRota(base, o.conversaLonga.rota))
    const campo = await achaAlvo(cdp, o.conversaLonga.campo)
    if (!campo) throw new Error(`could not find the field ${descreveAlvo(o.conversaLonga.campo)}`)
    await assenta(cdp)
    await cdp.envia('HeapProfiler.collectGarbage')
    await cdp.envia('HeapProfiler.collectGarbage')
    const { usedSize } = await cdp.envia<{ usedSize: number }>('Runtime.getHeapUsage')
    await clica(cdp, campo)
    await avalia(cdp, MEDE_TECLAS)
    const letras = [...FRASE.repeat(Math.ceil(o.conversaLonga.teclas / FRASE.length))].slice(
      0,
      o.conversaLonga.teclas,
    )
    for (const [i, ch] of letras.entries()) {
      await digita(cdp, ch)
      for (let t = 0; t < 200 && (await avalia<number>(cdp, 'window.__brotoTeclas.length')) <= i; t++)
        await espera(5)
    }
    const tempos = await avalia<number[]>(cdp, 'window.__brotoTeclas')
    if (tempos.length < letras.length)
      throw new Error(`the field only registered ${tempos.length} of ${letras.length} keys`)
    const ordenados = [...tempos].sort((a, b) => a - b)
    const no = (q: number) =>
      ordenados[Math.min(ordenados.length - 1, Math.floor(q * ordenados.length))] as number
    return { aberturaMs, digitacaoMs: no(0.5), digitacaoP90Ms: no(0.9), memoriaJsBytes: usedSize }
  } finally {
    await fecha()
  }
}

export async function medeDesempenho(o: OpcoesDesempenho): Promise<RodadaDesempenho[]> {
  const rodadas: RodadaDesempenho[] = []
  for (let i = 0; i < o.rodadas; i++) rodadas.push(await medeRodada(o))
  return rodadas
}
