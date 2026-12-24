import type { Dirent } from 'node:fs'
import { open, readdir, stat } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { looksLikeText } from './files'

const OUTSIDE_FOLDERS = new Set(['node_modules', '__pycache__', 'dist', 'coverage', 'target', 'venv'])
const SECRET_NAME =
  /^\.env|\.(pem|key|p12|pfx|keystore|jks)$|^id_(rsa|dsa|ecdsa|ed25519)|(^|[._-])(secrets?|segredos?|credentials?|credenciais)([._-]|$)/i

export const CODE_LIMITS = {
  achados: 100,
  achadosMax: 200,
  caminhos: 200,
  contexto: 5,
  linha: 300,
  arquivoBytes: 1024 * 1024,
  arquivos: 20_000,
  ms: 10_000,
  trechoLinhas: 2_000,
} as const

export const secretName = (name: string) => SECRET_NAME.test(name)

const MAX_ALTERNATIVES = 64

function expandKeys(glob: string): string[] {
  const doOpen = glob.indexOf('{')
  if (doOpen < 0) return [glob]
  let level = 0
  const cuts: number[] = []
  let close = -1
  for (let i = doOpen; i < glob.length; i++) {
    if (glob[i] === '{') level++
    else if (glob[i] === '}' && --level === 0) {
      close = i
      break
    } else if (glob[i] === ',' && level === 1) cuts.push(i)
  }
  if (close < 0) return [glob]
  const parts: string[] = []
  let ofOf = doOpen + 1
  for (const c of [...cuts, close]) {
    parts.push(glob.slice(ofOf, c))
    ofOf = c + 1
  }
  const output: string[] = []
  for (const part of parts)
    for (const rest of expandKeys(glob.slice(0, doOpen) + part + glob.slice(close + 1))) {
      output.push(rest)
      if (output.length > MAX_ALTERNATIVES) throw new Error('pattern has too many alternatives')
    }
  return output
}

function matchName(defaultValue: string, name: string): boolean {
  let current = new Array<boolean>(name.length + 1).fill(false)
  current[0] = true
  for (let p = 0; p < defaultValue.length; p++) {
    const c = defaultValue[p]
    const next = new Array<boolean>(name.length + 1).fill(false)
    if (c === '*') {
      let some = false
      for (let n = 0; n <= name.length; n++) {
        some = some || (current[n] as boolean)
        next[n] = some
      }
    } else {
      let kind: ((x: string) => boolean) | null = null
      if (c === '[') {
        const end = defaultValue.indexOf(']', p + 2)
        if (end > 0) {
          const inside = defaultValue.slice(p + 1, end)
          const deny = inside.startsWith('!') || inside.startsWith('^')
          const body = deny ? inside.slice(1) : inside
          kind = (x) => {
            let has = false
            for (let k = 0; k < body.length; k++) {
              if (body[k + 1] === '-' && k + 2 < body.length) {
                if (x >= (body[k] as string) && x <= (body[k + 2] as string)) has = true
                k += 2
              } else if (body[k] === x) has = true
            }
            return has !== deny
          }
          p = end
        }
      }
      for (let n = 0; n < name.length; n++) {
        if (!current[n]) continue
        const x = name[n] as string
        if (kind ? kind(x) : c === '?' || c === x) next[n + 1] = true
      }
    }
    current = next
  }
  return current[name.length] as boolean
}

function matchSegments(glob: string[], path: string[]): boolean {
  const memo = new Map<number, boolean>()
  const match = (g: number, c: number): boolean => {
    const key = g * (path.length + 1) + c
    const seen = memo.get(key)
    if (seen !== undefined) return seen
    let r: boolean
    if (g === glob.length) r = c === path.length
    else if (glob[g] === '**') r = match(g + 1, c) || (c < path.length && match(g, c + 1))
    else r = c < path.length && matchName(glob[g] as string, path[c] as string) && match(g + 1, c + 1)
    memo.set(key, r)
    return r
  }
  return match(0, 0)
}

export function globMatcher(glob: string): (path: string) => boolean {
  if (glob.length > 300) throw new Error('name pattern is too long')
  const alternatives = expandKeys(glob).map((g) => {
    const secs = g.split('/').filter((x, i, all) => x !== '' && !(x === '**' && all[i - 1] === '**'))
    return g.includes('/') ? secs : ['**', ...secs]
  })
  return (path) => {
    const parts = path.split('/')
    return alternatives.some((secs) => matchSegments(secs, parts))
  }
}

interface Walk {
  arquivos: AsyncGenerator<{ rel: string; abs: string }>
  parou: () => string | null
}

function walk(folder: string, start: string, concealed: boolean): Walk {
  const begin = Date.now()
  let seen = 0
  let reason: string | null = null
  async function* lower(dir: string): AsyncGenerator<{ rel: string; abs: string }> {
    let items: Dirent[]
    try {
      items = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    items.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    for (const i of items) {
      if (reason) return
      if (i.name.startsWith('.') && !concealed) continue
      const abs = join(dir, i.name)
      if (i.isDirectory()) {
        if (OUTSIDE_FOLDERS.has(i.name)) continue
        yield* lower(abs)
      } else if (i.isFile()) {
        if (++seen > CODE_LIMITS.arquivos) reason = `looked at ${CODE_LIMITS.arquivos} files`
        else if (Date.now() - begin > CODE_LIMITS.ms) reason = `over ${CODE_LIMITS.ms / 1000} s`
        if (reason) return
        yield { rel: relative(folder, abs).split(sep).join('/'), abs }
      }
    }
  }
  async function* all() {
    const info = await stat(start)
    if (info.isFile()) {
      yield { rel: relative(folder, start).split(sep).join('/'), abs: start }
      return
    }
    yield* lower(start)
  }
  return { arquivos: all(), parou: () => reason }
}

function relativeOnStart(folder: string, start: string) {
  const base = relative(folder, start).split(sep).join('/')
  return (rel: string) => (base && rel.startsWith(`${base}/`) ? rel.slice(base.length + 1) : rel)
}

export interface SearchOptions {
  padrao: string
  regex?: boolean
  arquivos?: string
  ignorarMaiusculas?: boolean
  contexto?: number
  max?: number
}

export interface CodeFinding {
  caminho: string
  linha: number
  texto: string
  antes?: string[]
  depois?: string[]
}

export interface SearchResult {
  achados: CodeFinding[]
  cortado: boolean
  parou: string | null
}

const cut = (line: string, inIn: number) => {
  const max = CODE_LIMITS.linha
  if (line.length <= max) return line
  const ofOf = Math.max(0, Math.min(inIn - max / 2, line.length - max))
  return `${ofOf > 0 ? '…' : ''}${line.slice(ofOf, ofOf + max)}${ofOf + max < line.length ? '…' : ''}`
}

const integer = (v: number | undefined, defaultValue: number, max: number) =>
  Math.max(0, Math.min(Math.floor(Number.isFinite(v) ? (v as number) : defaultValue), max))

export async function searchInCode(folder: string, start: string, o: SearchOptions): Promise<SearchResult> {
  if (!o.padrao) throw new Error('say what to look for')
  const lookup = o.regex ? await searchByRegex(o.padrao, o.ignorarMaiusculas === true) : searchByText(o)
  try {
    return await search(folder, start, o, lookup.acha)
  } finally {
    lookup.fecha()
  }
}

type Find = (lines: string[], limit: number, path: string) => Promise<[number, number][]>

function searchByText(o: SearchOptions): { acha: Find; fecha: () => void } {
  const target = o.ignorarMaiusculas ? o.padrao.toLowerCase() : o.padrao
  const inIn = o.ignorarMaiusculas
    ? (l: string) => l.toLowerCase().indexOf(target)
    : (l: string) => l.indexOf(target)
  return {
    acha: async (lines, limit) => {
      const output: [number, number][] = []
      for (let n = 0; n < lines.length && output.length < limit; n++) {
        const c = inIn(lines[n] as string)
        if (c >= 0) output.push([n, c])
      }
      return output
    },
    fecha: () => {},
  }
}

export const REGEX_MS_BY_FILE = 2_000

const WORKER_CODE = `let re
self.onmessage = (e) => {
  const d = e.data
  if (d.padrao !== undefined) {
    try { re = new RegExp(d.padrao, d.flags); postMessage({ ok: true }) } catch (x) { postMessage({ erro: String(x && x.message) }) }
    return
  }
  const saida = []
  for (let n = 0; n < d.linhas.length && saida.length < d.limite; n++) {
    const c = d.linhas[n].search(re)
    if (c >= 0) saida.push([n, c])
  }
  postMessage({ achados: saida })
}`

async function searchByRegex(
  defaultValue: string,
  ignoreUppercase: boolean,
): Promise<{ acha: Find; fecha: () => void }> {
  if (typeof Worker === 'undefined')
    throw new Error('regular expression search is unavailable here: use the exact text')
  const url = URL.createObjectURL(new Blob([WORKER_CODE], { type: 'application/javascript' }))
  const worker = new Worker(url)
  const close = () => {
    worker.terminate()
    URL.revokeObjectURL(url)
  }
  const request = <T>(msg: unknown, where: string) =>
    new Promise<T>((ok, failure) => {
      const time = setTimeout(() => {
        close()
        failure(
          new Error(
            `the regular expression took more than ${REGEX_MS_BY_FILE / 1000} s ${where}: simplify it or use the exact text`,
          ),
        )
      }, REGEX_MS_BY_FILE)
      worker.onmessage = (e: MessageEvent) => {
        clearTimeout(time)
        ok(e.data as T)
      }
      worker.postMessage(msg)
    })
  try {
    const ready = await request<{ ok?: true; erro?: string }>(
      { padrao: defaultValue, flags: ignoreUppercase ? 'i' : '' },
      'to start',
    )
    if (ready.erro) throw new Error(`invalid regular expression: ${ready.erro}`)
  } catch (error) {
    close()
    throw error
  }
  return {
    acha: async (lines, limit, path) =>
      (await request<{ achados: [number, number][] }>({ linhas: lines, limite: limit }, `in ${path}`))
        .achados,
    fecha: close,
  }
}

async function search(folder: string, start: string, o: SearchOptions, find: Find): Promise<SearchResult> {
  const filter = o.arquivos ? globMatcher(o.arquivos) : null
  const max = integer(o.max, CODE_LIMITS.achados, CODE_LIMITS.achadosMax) || 1
  const context = integer(o.contexto, 0, CODE_LIMITS.contexto)
  const findings: CodeFinding[] = []
  const c = walk(folder, start, false)
  const ofStart = relativeOnStart(folder, start)
  for await (const { rel, abs } of c.arquivos) {
    const name = rel.slice(rel.lastIndexOf('/') + 1)
    if (secretName(name)) continue
    if (filter && !filter(ofStart(rel))) continue
    const text = await textOf(abs)
    if (text === null) continue
    const lines = text.split(/\r?\n/)
    for (const [n, inIn] of await find(lines, max + 1 - findings.length, rel)) {
      if (findings.length === max) return { achados: findings, cortado: true, parou: null }
      const finding: CodeFinding = { caminho: rel, linha: n + 1, texto: cut(lines[n] as string, inIn) }
      if (context) {
        finding.antes = lines.slice(Math.max(0, n - context), n).map((l) => cut(l, 0))
        finding.depois = lines.slice(n + 1, n + 1 + context).map((l) => cut(l, 0))
      }
      findings.push(finding)
    }
  }
  return { achados: findings, cortado: false, parou: c.parou() }
}

async function textOf(abs: string): Promise<string | null> {
  const f = await open(abs, 'r').catch(() => null)
  if (!f) return null
  try {
    const { size } = await f.stat()
    if (size > CODE_LIMITS.arquivoBytes) return null
    const data = Buffer.alloc(size)
    await f.read(data, 0, size, 0)
    return looksLikeText(data) ? data.toString('utf8') : null
  } finally {
    await f.close()
  }
}

export interface ResultFind {
  caminhos: string[]
  cortado: boolean
  parou: string | null
}

export async function findFiles(folder: string, start: string, glob: string): Promise<ResultFind> {
  if (!glob) throw new Error('say the name pattern, like **/*.ts')
  const match = globMatcher(glob)
  const concealed = /(^|\/)\./.test(glob)
  const paths: string[] = []
  const c = walk(folder, start, concealed)
  const ofStart = relativeOnStart(folder, start)
  for await (const { rel } of c.arquivos) {
    if (!match(ofStart(rel))) continue
    if (paths.length === CODE_LIMITS.caminhos) return { caminhos: paths, cortado: true, parou: null }
    paths.push(rel)
  }
  return { caminhos: paths, cortado: false, parou: c.parou() }
}

export function showSearch(r: SearchResult, defaultValue: string): string {
  if (!r.achados.length)
    return r.parou
      ? `Nothing found, but the search stopped before the end (${r.parou}): name a folder.`
      : 'Nothing found.'
  const lines: string[] = []
  let current = ''
  for (const a of r.achados) {
    if (a.caminho !== current) {
      if (current) lines.push('')
      lines.push(a.caminho)
      current = a.caminho
    }
    a.antes?.forEach((t, i) => {
      lines.push(`  ${a.linha - (a.antes?.length ?? 0) + i}- ${t}`)
    })
    lines.push(`  ${a.linha}: ${a.texto}`)
    a.depois?.forEach((t, i) => {
      lines.push(`  ${a.linha + 1 + i}- ${t}`)
    })
  }
  if (r.cortado)
    lines.push(
      '',
      `Showing the first ${r.achados.length} matches of "${defaultValue}". Narrow it with a folder, files (like *.ts) or a more exact pattern.`,
    )
  else if (r.parou)
    lines.push('', `The search stopped before the end (${r.parou}): name a folder to look at the rest.`)
  return lines.join('\n')
}

export function showFind(r: ResultFind): string {
  if (!r.caminhos.length)
    return r.parou
      ? `No files, but the search stopped before the end (${r.parou}): name a folder.`
      : 'No files.'
  const end = r.cortado
    ? `\n\nShowing the first ${r.caminhos.length}. Narrow the pattern or name a folder.`
    : r.parou
      ? `\n\nThe search stopped before the end (${r.parou}): name a folder to look at the rest.`
      : ''
  return r.caminhos.join('\n') + end
}

export function snippet(text: string, maxChars: number, ofLine?: number, howMany?: number): string {
  const requestedSnippet = ofLine !== undefined || howMany !== undefined
  if (!requestedSnippet && text.length <= maxChars) return text
  const lines = text.split('\n')
  const total = lines.length
  const ofOf = Math.max(1, Math.floor(ofLine ?? 1))
  if (ofOf > total) return `The file has ${total} lines; there is no line ${ofOf}.`
  const until = Math.min(
    total,
    ofOf -
      1 +
      Math.max(1, Math.min(Math.floor(howMany ?? CODE_LIMITS.trechoLinhas), CODE_LIMITS.trechoLinhas)),
  )
  const output: string[] = []
  let used = 0
  let lastOne = ofOf - 1
  for (let n = ofOf; n <= until; n++) {
    const line = lines[n - 1] as string
    if (used + line.length + 1 > maxChars) {
      if (n === ofOf) {
        output.push(`${line.slice(0, maxChars)}…`)
        lastOne = n
      }
      break
    }
    output.push(line)
    used += line.length + 1
    lastOne = n
  }
  const head = `[lines ${ofOf} to ${lastOne} of ${total}]`
  const proceed = lastOne < total ? `\n[continues: ler_arquivo with de_linha ${lastOne + 1}]` : ''
  return `${head}\n${output.join('\n')}${proceed}`
}

function linesOf(text: string, target: string): number[] {
  const lines: number[] = []
  let ofOf = text.indexOf(target)
  while (ofOf >= 0) {
    lines.push(text.slice(0, ofOf).split('\n').length)
    ofOf = text.indexOf(target, ofOf + Math.max(1, target.length))
  }
  return lines
}

export function swapInText(text: string, swap: string, by: string, all = false) {
  if (!swap) throw new Error('say the snippet to replace, as it is in the file')
  if (swap === by) throw new Error('the new snippet is the same as the old one')
  let old = swap
  let fresh = by
  if (!text.includes(old) && text.includes('\r\n')) {
    old = swap.replace(/\r?\n/g, '\r\n')
    fresh = by.replace(/\r?\n/g, '\r\n')
  }
  const where = linesOf(text, old)
  if (!where.length)
    throw new Error(
      'the snippet is not in the file: copy it exactly as it is (spaces and line breaks), reading the file with ler_arquivo or finding it with buscar_no_codigo',
    )
  if (where.length > 1 && !all)
    throw new Error(
      `the snippet appears ${where.length} times (lines ${where.slice(0, 10).join(', ')}): include more surrounding lines to make it unique, or use todas to replace all`,
    )
  return {
    texto: all ? text.split(old).join(fresh) : text.replace(old, () => fresh),
    trocas: where.length,
    linhas: where,
  }
}
