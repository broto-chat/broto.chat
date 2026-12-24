import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'

export type ProcessState = 'rodando' | 'terminou' | 'parado' | 'perdido'

export interface Process {
  id: string
  agente: string
  nome: string
  comando: string
  pid: number
  estado: ProcessState
  inicio: number
  fim: number | null
  codigo: number | null
  portas: number[]
  segredos?: string[]
  github?: boolean
}

export interface SeenProcess extends Process {
  saida: string
  bytes: number
}

export const MAX_PROCESSES = 6
const RECORDED_LOG_LIMIT = 20 * 1024 * 1024
const FOLDER = '.broto/processos'
const STATE_SAVED_PROCESSES = 40

export function outputPorts(t: string): number[] {
  const r = new Set<number>()
  for (const m of t.matchAll(/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::\]|\[::1\]):(\d{2,5})\b/g))
    r.add(Number(m[1]))
  for (const m of t.matchAll(/\b(?:port|porta|listening on|escutando)(?:\s*:)?\s*(\d{2,5})\b/gi))
    r.add(Number(m[1]))
  return [...r].filter((p) => p >= 80 && p <= 65535).sort((a, b) => a - b)
}

function lastWholeLines(path: string, maxBytes: number) {
  if (!existsSync(path)) return { texto: '', tamanho: 0 }
  const size = statSync(path).size
  const n = Math.min(maxBytes, size)
  const buf = Buffer.alloc(n)
  const fd = openSync(path, 'r')
  try {
    readSync(fd, buf, 0, n, size - n)
  } finally {
    closeSync(fd)
  }
  let t = buf.toString('utf8')
  if (n < size) t = t.slice(t.indexOf('\n') + 1)
  return { texto: t, tamanho: size }
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

export class ProcessManager {
  private filhosDestaExecucao = new Map<string, ReturnType<typeof Bun.spawn>>()

  constructor(
    private o: {
      ambiente?: (agent: string) => Record<string, string | undefined>
      wrap?: ((command: string[]) => string[]) | undefined
      records?: ((folder: string) => string) | undefined
    } = {},
  ) {}

  private folderOf(folder: string) {
    const p = this.o.records?.(folder) ?? join(folder, FOLDER)
    mkdirSync(p, { recursive: true })
    return p
  }

  private readState(folder: string): Process[] {
    try {
      return JSON.parse(readFileSync(join(this.folderOf(folder), 'estado.json'), 'utf8')) as Process[]
    } catch {
      return []
    }
  }

  private recordState(folder: string, list: Process[]) {
    writeFileSync(
      join(this.folderOf(folder), 'estado.json'),
      JSON.stringify(list.slice(-STATE_SAVED_PROCESSES), null, 1),
    )
  }

  private update(folder: string, id: string, f: (p: Process) => Process) {
    this.recordState(
      folder,
      this.readState(folder).map((p) => (p.id === id ? f(p) : p)),
    )
  }

  list(agent: string, folder: string): Process[] {
    let changed = false
    const list = this.readState(folder).map((p) => {
      if (p.agente !== agent || p.estado !== 'rodando' || this.filhosDestaExecucao.has(p.id) || alive(p.pid))
        return p
      changed = true
      return { ...p, estado: 'perdido' as const, fim: p.fim ?? Date.now() }
    })
    if (changed) this.recordState(folder, list)
    return list.filter((p) => p.agente === agent)
  }

  start(d: {
    agente: string
    pasta: string
    comando: string
    nome?: string
    cwd?: string
    env?: Record<string, string>
    segredos?: string[]
    github?: boolean
  }): Process {
    const running = this.list(d.agente, d.pasta).filter((p) => p.estado === 'rodando')
    if (running.length >= MAX_PROCESSES)
      throw new Error(`there are already ${MAX_PROCESSES} processes running: stop one first (processo_parar)`)
    const id = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    const log = join(this.folderOf(d.pasta), `${id}.log`)
    const fd = openSync(log, 'a')
    const cmd =
      process.platform === 'win32'
        ? ['powershell', '-NoProfile', '-NonInteractive', '-Command', d.comando]
        : ['bash', '-lc', `set -o pipefail\n${d.comando}`]
    let child: ReturnType<typeof Bun.spawn>
    try {
      child = Bun.spawn(this.o.wrap?.(cmd) ?? cmd, {
        cwd: d.cwd ?? d.pasta,
        env: { ...this.o.ambiente?.(d.agente), ...d.env },
        stdin: 'ignore',
        stdout: fd,
        stderr: fd,
        ...(process.platform !== 'win32' ? { detached: true } : {}),
      })
    } finally {
      closeSync(fd)
    }
    const p: Process = {
      id,
      agente: d.agente,
      nome: (d.nome ?? d.comando).slice(0, 80),
      comando: d.comando.slice(0, 2000),
      pid: child.pid,
      estado: 'rodando',
      inicio: Date.now(),
      fim: null,
      codigo: null,
      portas: [],
      ...(d.segredos?.length ? { segredos: d.segredos.slice(0, 20) } : {}),
      ...(d.github ? { github: true } : {}),
    }
    this.filhosDestaExecucao.set(id, child)
    this.recordState(d.pasta, [...this.readState(d.pasta), p])
    void child.exited.then((code) => {
      this.filhosDestaExecucao.delete(id)
      this.update(d.pasta, id, (x) => ({
        ...x,
        estado: x.estado === 'parado' ? 'parado' : 'terminou',
        fim: Date.now(),
        codigo: child.signalCode ? 128 + 15 : code,
      }))
    })
    const logSizeWatcher = setInterval(() => {
      if (!this.filhosDestaExecucao.has(id)) return clearInterval(logSizeWatcher)
      try {
        if (statSync(log).size > RECORDED_LOG_LIMIT) {
          writeFileSync(log, '\n[broto] output over 20 MB: the rest was not recorded\n', { flag: 'a' })
          clearInterval(logSizeWatcher)
        }
      } catch {
        clearInterval(logSizeWatcher)
      }
    }, 5000)
    logSizeWatcher.unref?.()
    return p
  }

  sees(agent: string, folder: string, id: string, lines = 80): SeenProcess {
    const p = this.list(agent, folder).find((x) => x.id === id)
    if (!p) throw new Error('that process does not exist')
    const file = join(this.folderOf(folder), `${id}.log`)
    const { texto, tamanho } = lastWholeLines(file, 64 * 1024)
    const output = texto
      .split('\n')
      .slice(-Math.max(1, Math.min(lines, 400)))
      .join('\n')
    const ports = outputPorts(lastWholeLines(file, 512 * 1024).texto)
    if (ports.join() !== p.portas.join()) this.update(folder, id, (x) => ({ ...x, portas: ports }))
    return { ...p, portas: ports, saida: output, bytes: tamanho }
  }

  async target(agent: string, folder: string, id: string): Promise<Process> {
    const p = this.list(agent, folder).find((x) => x.id === id)
    if (!p) throw new Error('that process does not exist')
    if (p.estado !== 'rodando') return p
    this.update(folder, id, (x) => ({ ...x, estado: 'parado' }))
    const target = process.platform === 'win32' ? p.pid : -p.pid
    try {
      process.kill(target, 'SIGTERM')
    } catch {}
    for (let i = 0; i < 50 && alive(p.pid); i++) await new Promise((r) => setTimeout(r, 100))
    if (alive(p.pid))
      try {
        process.kill(target, 'SIGKILL')
      } catch {}
    if (!this.filhosDestaExecucao.has(id))
      this.update(folder, id, (x) => ({ ...x, fim: x.fim ?? Date.now() }))
    return this.list(agent, folder).find((x) => x.id === id) as Process
  }

  end() {
    for (const child of this.filhosDestaExecucao.values())
      try {
        process.kill(-child.pid, 'SIGTERM')
      } catch {}
  }

  async forAll(agent: string, folder: string) {
    for (const p of this.list(agent, folder))
      if (p.estado === 'rodando') await this.target(agent, folder, p.id)
  }
}
