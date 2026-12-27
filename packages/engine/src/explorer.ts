import { spawn } from 'node:child_process'
import type { EventEmitter } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'

export interface ExploredFunction {
  id: string
  rota: string
}

export interface ExplorerOptions {
  endereco: string
  funcoes: ExploredFunction[]
  saida: string
  raiz?: string
  antesDeAbrir?: string
  cliques?: number
  chrome?: string
  semSandbox?: boolean
}

export interface Shot {
  funcao: string
  tema: 'claro' | 'escuro'
  tela: 'computador' | 'celular'
  arquivo: string
  erros: string[]
}

const WIDTHS = [
  { nome: 'computador', largura: 1440, altura: 900, celular: false },
  { nome: 'celular', largura: 400, altura: 860, celular: true },
] as const
const THEMES = ['claro', 'escuro'] as const

export const DO_NOT_CLICK =
  /apagar|excluir|remover|deletar|delete|remove|destroy|sair|logout|log out|sign out|desconectar|disconnect|pagar|pay\b|comprar|buy|purchase|assinar|subscribe|enviar|send|publicar|publish|deploy|desfazer|cancelar|cancel|revogar|revoke|arquivar|archive|resetar|reset|zerar|limpar|clear|desativar|disable|desligar|transferir|transfer|convidar|invite|aprovar|approve|recusar|reject|restaurar|restore|sobrescrever|overwrite|confirmar|confirm/i

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

type Pipes = { input: NodeJS.WritableStream; output: NodeJS.ReadableStream }

export class Cdp {
  private seq = 0
  private session: string | undefined
  private closed: Error | undefined
  private readonly pendentes = new Map<number, { ok: (v: unknown) => void; falha: (e: Error) => void }>()
  private readonly ouvintes = new Map<string, ((p: Record<string, unknown>) => void)[]>()
  constructor(private readonly pipes: Pipes) {
    let rest = ''
    pipes.output.setEncoding('utf8')
    pipes.output.on('data', (d: string) => {
      const parts = `${rest}${d}`.split('\0')
      rest = parts.pop() ?? ''
      for (const part of parts) this.receive(part)
    })
    pipes.input.on('error', (e: Error) => this.fail(e))
  }

  private receive(raw: string) {
    const m = JSON.parse(raw) as {
      id?: number
      result?: unknown
      error?: { message: string }
      method?: string
      params?: Record<string, unknown>
    }
    if (m.id !== undefined) {
      const p = this.pendentes.get(m.id)
      this.pendentes.delete(m.id)
      if (m.error) p?.falha(new Error(m.error.message))
      else p?.ok(m.result)
    } else if (m.method) for (const f of this.ouvintes.get(m.method) ?? []) f(m.params ?? {})
  }

  async openTab() {
    const { targetId } = await this.send<{ targetId: string }>('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await this.send<{ sessionId: string }>('Target.attachToTarget', {
      targetId,
      flatten: true,
    })
    this.session = sessionId
  }

  fail(error: Error) {
    this.closed ??= error
    for (const p of this.pendentes.values()) p.falha(this.closed)
    this.pendentes.clear()
  }

  send<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    if (this.closed) return Promise.reject(this.closed)
    const id = ++this.seq
    return new Promise((ok, failure) => {
      this.pendentes.set(id, { ok: ok as (v: unknown) => void, falha: failure })
      const session = this.session ? { sessionId: this.session } : {}
      this.pipes.input.write(`${JSON.stringify({ id, method, params, ...session })}\0`)
    })
  }

  inIn(event: string, f: (p: Record<string, unknown>) => void) {
    this.ouvintes.set(event, [...(this.ouvintes.get(event) ?? []), f])
  }

  next(event: string, ms: number): Promise<void> {
    return new Promise((ok) => {
      const f = () => {
        this.ouvintes.set(
          event,
          (this.ouvintes.get(event) ?? []).filter((x) => x !== f),
        )
        clearTimeout(t)
        ok()
      }
      const t = setTimeout(f, ms)
      this.ouvintes.set(event, [...(this.ouvintes.get(event) ?? []), f])
    })
  }

  close() {
    this.fail(new Error('Chrome closed'))
    this.pipes.input.end()
  }
}

export function findChrome(data?: string): string {
  const candidates = [
    data,
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean) as string[]
  const finding = candidates.find((c) => existsSync(c))
  if (!finding) throw new Error('Chrome not found. Install Chrome or Chromium, or say where it is.')
  return finding
}

export async function openChrome(binary: string, withoutSandbox: boolean) {
  const data = mkdtempSync(join(tmpdir(), 'explorador-'))
  const proc = spawn(
    binary,
    [
      '--headless=new',
      '--remote-debugging-pipe',
      `--user-data-dir=${data}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--hide-scrollbars',
      '--disable-background-networking',
      '--allow-file-access-from-files',
      ...(withoutSandbox || process.getuid?.() === 0 ? ['--no-sandbox'] : []),
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] },
  )
  const events = proc as unknown as EventEmitter
  const [, , , input, output] = proc.stdio
  if (!input || !output) {
    const reason = await new Promise<Error>((ok) => events.once('error', ok))
    rmSync(data, { recursive: true, force: true })
    throw new Error(`Chrome did not open: ${reason.message}`)
  }
  const cdp = new Cdp({ input: input as NodeJS.WritableStream, output: output as NodeJS.ReadableStream })
  let chromeError = ''
  proc.stderr?.on('data', (d) => {
    chromeError = `${chromeError}${d}`.slice(-800)
  })
  const exited = new Promise<void>((ok) => {
    const done = () => {
      cdp.fail(new Error(`Chrome closed: ${chromeError}`))
      ok()
    }
    events.once('close', done)
    events.once('error', done)
  })
  const close = async () => {
    cdp.close()
    proc.kill()
    await Promise.race([exited, wait(5_000)])
    rmSync(data, { recursive: true, force: true })
  }
  const deadline = setTimeout(() => cdp.fail(new Error('Chrome did not answer in time')), 60_000)
  try {
    await cdp.openTab()
    return { cdp, fecha: close }
  } catch (e) {
    await close()
    throw new Error(`Chrome did not open (${(e as Error).message}): ${chromeError}`)
  } finally {
    clearTimeout(deadline)
  }
}

const ROUTE_PLACEHOLDER = /\{(route|rota)\}/

export const routeAddress = (address: string, route: string) =>
  ROUTE_PLACEHOLDER.test(address)
    ? address.replace(ROUTE_PLACEHOLDER, route)
    : `${address.replace(/\/$/, '')}${route}`

const FIND_CLICKABLE = `(() => {
  const nao = ${DO_NOT_CLICK.toString()}
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth }
  const els = [...document.querySelectorAll('button, [role=tab], [role=button], a[href^="#"], summary')]
    .filter((el) => !el.disabled && vis(el))
    .filter((el) => !nao.test((el.innerText || el.getAttribute('aria-label') || el.title || '').trim()))
  els.forEach((el, i) => el.setAttribute('data-explorador', String(i)))
  return els.map((el, i) => ({ i, texto: (el.innerText || el.getAttribute('aria-label') || el.title || '').trim().slice(0, 60) }))
})()`

export async function explore(o: ExplorerOptions): Promise<Shot[]> {
  const base = /^[a-z]+:\/\//.test(o.endereco)
    ? o.endereco
    : `file://${isAbsolute(o.endereco) ? o.endereco : join(o.raiz ?? process.cwd(), o.endereco)}`
  const { cdp, fecha } = await openChrome(findChrome(o.chrome), o.semSandbox === true)
  const shots: Shot[] = []
  try {
    let errors: string[] = []
    cdp.inIn('Runtime.exceptionThrown', (p) => {
      const d = p.exceptionDetails as { text?: string; exception?: { description?: string } }
      errors.push(`exception: ${(d.exception?.description ?? d.text ?? '').split('\n')[0]}`)
    })
    cdp.inIn('Runtime.consoleAPICalled', (p) => {
      if (p.type !== 'error') return
      const args = (p.args as { value?: unknown; description?: string }[]) ?? []
      errors.push(
        `console: ${args
          .map((a) => String(a.value ?? a.description ?? ''))
          .join(' ')
          .slice(0, 300)}`,
      )
    })
    cdp.inIn('Log.entryAdded', (p) => {
      const e = p.entry as { level: string; text: string; url?: string }
      if (e.level !== 'error') return
      if (e.url && /^https?:/.test(e.url) && !e.url.startsWith(base.split('#')[0] as string)) return
      errors.push(`log: ${e.text}${e.url ? ` (${e.url})` : ''}`.slice(0, 300))
    })
    await Promise.all([cdp.send('Page.enable'), cdp.send('Runtime.enable'), cdp.send('Log.enable')])
    if (o.antesDeAbrir) await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: o.antesDeAbrir })
    mkdirSync(o.saida, { recursive: true })
    const doOpen = async (route: string) => {
      const white = cdp.next('Page.loadEventFired', 5_000)
      await cdp.send('Page.navigate', { url: 'about:blank' })
      await white
      errors = []
      const loaded = cdp.next('Page.loadEventFired', 10_000)
      const nav = await cdp.send<{ errorText?: string }>('Page.navigate', {
        url: routeAddress(base, route),
      })
      if (nav.errorText) errors.push(`did not open: ${nav.errorText}`)
      await loaded
      await wait(1500)
    }
    for (const f of o.funcoes)
      for (const t of WIDTHS)
        for (const theme of THEMES) {
          await cdp.send('Emulation.setDeviceMetricsOverride', {
            width: t.largura,
            height: t.altura,
            deviceScaleFactor: 1,
            mobile: t.celular,
          })
          await cdp.send('Emulation.setEmulatedMedia', {
            features: [
              { name: 'prefers-color-scheme', value: theme === 'escuro' ? 'dark' : 'light' },
              { name: 'prefers-reduced-motion', value: 'reduce' },
            ],
          })
          await doOpen(f.rota)
          const { data } = await cdp.send<{ data: string }>('Page.captureScreenshot', { format: 'png' })
          const file = join(o.saida, `${f.id}-${t.nome}-${theme}.png`)
          writeFileSync(file, Buffer.from(data, 'base64'))
          const ofScreen = [...errors]
          if ((o.cliques ?? 0) > 0 && t.nome === 'computador' && theme === 'claro') {
            const { result } = await cdp.send<{ result: { value: { i: number; texto: string }[] } }>(
              'Runtime.evaluate',
              { expression: FIND_CLICKABLE, returnByValue: true },
            )
            for (const target of (result.value ?? []).slice(0, o.cliques)) {
              await doOpen(f.rota)
              await cdp.send('Runtime.evaluate', { expression: FIND_CLICKABLE })
              await cdp.send('Runtime.evaluate', {
                expression: `document.querySelector('[data-explorador="${target.i}"]')?.click()`,
              })
              await wait(800)
              for (const e of errors) ofScreen.push(`depois de clicar em "${target.texto || target.i}": ${e}`)
            }
          }
          shots.push({
            funcao: f.id,
            tema: theme,
            tela: t.nome,
            arquivo: file,
            erros: [...new Set(ofScreen)],
          })
        }
  } finally {
    await fecha()
  }
  return shots
}

if (process.argv[2] && process.argv[1] && /explorador\.(ts|mjs|js)$/.test(process.argv[1])) {
  const o = JSON.parse(readFileSync(process.argv[2], 'utf8')) as ExplorerOptions
  explore(o)
    .then((t) => {
      process.stdout.write(`${JSON.stringify(t)}\n`)
      process.exit(0)
    })
    .catch((e) => {
      process.stdout.write(`${JSON.stringify({ erro: (e as Error).message })}\n`)
      process.exit(1)
    })
}
