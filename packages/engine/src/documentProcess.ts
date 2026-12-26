import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cannotRead, isDocument, parseDocument } from './documents'

export const DOCUMENT_COMMAND = 'ler-documento'

export interface ReaderLimits {
  milliseconds: number
  bytes: number
}

const LIMITS: ReaderLimits = { milliseconds: 30_000, bytes: 1024 * 1024 * 1024 }
const WATCH_EVERY_MS = 100
const MAX_READERS = 2

let readers = 0
const waiting: (() => void)[] = []

async function takeSlot() {
  if (readers < MAX_READERS) readers++
  else await new Promise<void>((resolve) => waiting.push(resolve))
}

function freeSlot() {
  const next = waiting.shift()
  if (next) next()
  else readers--
}

function command(path: string) {
  const script = join(import.meta.dir, 'documentChild.ts')
  const compiled = script.includes('$bunfs') || script.includes('~BUN')
  return [process.execPath, compiled ? DOCUMENT_COMMAND : script, path]
}

async function memoryOf(pid: number) {
  if (process.platform === 'linux') {
    try {
      return Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, 'utf8'))?.[1] ?? 0) * 1024
    } catch {
      return 0
    }
  }
  if (process.platform !== 'darwin') return 0
  const ps = Bun.spawn(['ps', '-o', 'rss=', '-p', String(pid)], { stdout: 'pipe', stderr: 'ignore' })
  return Number((await new Response(ps.stdout).text()).trim()) * 1024
}

export async function documentText(path: string, data: Buffer, limits = LIMITS): Promise<string> {
  if (!isDocument(path, data)) return parseDocument(path, data)
  await takeSlot()
  try {
    return await readApart(path, data, limits)
  } finally {
    freeSlot()
  }
}

async function readApart(path: string, data: Buffer, limits: ReaderLimits) {
  const child = Bun.spawn(command(path), { stdin: data, stdout: 'pipe', stderr: 'ignore', env: {} })
  let stopped = ''
  const stop = (why: string) => {
    stopped ||= why
    child.kill('SIGKILL')
  }
  const deadline = setTimeout(() => stop('it takes too long to read.'), limits.milliseconds)
  const watch = setInterval(async () => {
    if ((await memoryOf(child.pid)) > limits.bytes) stop('it needs too much memory to read.')
  }, WATCH_EVERY_MS)
  try {
    const [out, code] = await Promise.all([new Response(child.stdout).text(), child.exited])
    if (code === 0 && !stopped) return out
    return cannotRead(path, data.length, stopped || 'the reader stopped before finishing.')
  } finally {
    clearTimeout(deadline)
    clearInterval(watch)
  }
}

export async function runDocumentReader(path: string) {
  const data = Buffer.from(await Bun.stdin.arrayBuffer())
  await Bun.write(Bun.stdout, await parseDocument(path, data))
}
