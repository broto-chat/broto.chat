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

export type EstadoProcesso = 'rodando' | 'terminou' | 'parado' | 'perdido'

export interface Processo {
  id: string
  agente: string
  nome: string
  comando: string
  pid: number
  estado: EstadoProcesso
  inicio: number
  fim: number | null
  codigo: number | null
  portas: number[]
  segredos?: string[]
  github?: boolean
}

export interface VistaProcesso extends Processo {
  saida: string
  bytes: number
}

export const MAX_PROCESSOS = 6
const LIMITE_DO_LOG_GRAVADO = 20 * 1024 * 1024
const PASTA = '.broto/processos'
const PROCESSOS_GUARDADOS_NO_ESTADO = 40

export function portasDaSaida(t: string): number[] {
  const r = new Set<number>()
  for (const m of t.matchAll(/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::\]|\[::1\]):(\d{2,5})\b/g))
    r.add(Number(m[1]))
  for (const m of t.matchAll(/\b(?:port|porta|listening on|escutando)\s*:?\s*(\d{2,5})\b/gi))
    r.add(Number(m[1]))
  return [...r].filter((p) => p >= 80 && p <= 65535).sort((a, b) => a - b)
}

function ultimasLinhasInteiras(caminho: string, maxBytes: number) {
  if (!existsSync(caminho)) return { texto: '', tamanho: 0 }
  const tamanho = statSync(caminho).size
  const n = Math.min(maxBytes, tamanho)
  const buf = Buffer.alloc(n)
  const fd = openSync(caminho, 'r')
  try {
    readSync(fd, buf, 0, n, tamanho - n)
  } finally {
    closeSync(fd)
  }
  let t = buf.toString('utf8')
  if (n < tamanho) t = t.slice(t.indexOf('\n') + 1)
  return { texto: t, tamanho }
}

const vivo = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

export class GerenteDeProcessos {
  private filhosDestaExecucao = new Map<string, ReturnType<typeof Bun.spawn>>()

  constructor(private o: { ambiente?: (agente: string) => Record<string, string | undefined> } = {}) {}

  private pastaDe(pasta: string) {
    const p = join(pasta, PASTA)
    mkdirSync(p, { recursive: true })
    return p
  }

  private leEstado(pasta: string): Processo[] {
    try {
      return JSON.parse(readFileSync(join(this.pastaDe(pasta), 'estado.json'), 'utf8')) as Processo[]
    } catch {
      return []
    }
  }

  private gravaEstado(pasta: string, lista: Processo[]) {
    writeFileSync(
      join(this.pastaDe(pasta), 'estado.json'),
      JSON.stringify(lista.slice(-PROCESSOS_GUARDADOS_NO_ESTADO), null, 1),
    )
  }

  private atualiza(pasta: string, id: string, f: (p: Processo) => Processo) {
    this.gravaEstado(
      pasta,
      this.leEstado(pasta).map((p) => (p.id === id ? f(p) : p)),
    )
  }

  lista(agente: string, pasta: string): Processo[] {
    let mudou = false
    const lista = this.leEstado(pasta).map((p) => {
      if (p.agente !== agente || p.estado !== 'rodando' || this.filhosDestaExecucao.has(p.id) || vivo(p.pid))
        return p
      mudou = true
      return { ...p, estado: 'perdido' as const, fim: p.fim ?? Date.now() }
    })
    if (mudou) this.gravaEstado(pasta, lista)
    return lista.filter((p) => p.agente === agente)
  }

  inicia(d: {
    agente: string
    pasta: string
    comando: string
    nome?: string
    cwd?: string
    env?: Record<string, string>
    segredos?: string[]
    github?: boolean
  }): Processo {
    const rodando = this.lista(d.agente, d.pasta).filter((p) => p.estado === 'rodando')
    if (rodando.length >= MAX_PROCESSOS)
      throw new Error(`there are already ${MAX_PROCESSOS} processes running: stop one first (processo_parar)`)
    const id = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    const log = join(this.pastaDe(d.pasta), `${id}.log`)
    const fd = openSync(log, 'a')
    const cmd =
      process.platform === 'win32'
        ? ['powershell', '-NoProfile', '-NonInteractive', '-Command', d.comando]
        : ['bash', '-lc', `set -o pipefail\n${d.comando}`]
    let filho: ReturnType<typeof Bun.spawn>
    try {
      filho = Bun.spawn(cmd, {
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
    const p: Processo = {
      id,
      agente: d.agente,
      nome: (d.nome ?? d.comando).slice(0, 80),
      comando: d.comando.slice(0, 2000),
      pid: filho.pid,
      estado: 'rodando',
      inicio: Date.now(),
      fim: null,
      codigo: null,
      portas: [],
      ...(d.segredos?.length ? { segredos: d.segredos.slice(0, 20) } : {}),
      ...(d.github ? { github: true } : {}),
    }
    this.filhosDestaExecucao.set(id, filho)
    this.gravaEstado(d.pasta, [...this.leEstado(d.pasta), p])
    void filho.exited.then((codigo) => {
      this.filhosDestaExecucao.delete(id)
      this.atualiza(d.pasta, id, (x) => ({
        ...x,
        estado: x.estado === 'parado' ? 'parado' : 'terminou',
        fim: Date.now(),
        codigo: filho.signalCode ? 128 + 15 : codigo,
      }))
    })
    const vigiaDoTamanhoDoLog = setInterval(() => {
      if (!this.filhosDestaExecucao.has(id)) return clearInterval(vigiaDoTamanhoDoLog)
      try {
        if (statSync(log).size > LIMITE_DO_LOG_GRAVADO) {
          writeFileSync(log, '\n[broto] output over 20 MB: the rest was not recorded\n', { flag: 'a' })
          clearInterval(vigiaDoTamanhoDoLog)
        }
      } catch {
        clearInterval(vigiaDoTamanhoDoLog)
      }
    }, 5000)
    vigiaDoTamanhoDoLog.unref?.()
    return p
  }

  ve(agente: string, pasta: string, id: string, linhas = 80): VistaProcesso {
    const p = this.lista(agente, pasta).find((x) => x.id === id)
    if (!p) throw new Error('that process does not exist')
    const arquivo = join(this.pastaDe(pasta), `${id}.log`)
    const { texto, tamanho } = ultimasLinhasInteiras(arquivo, 64 * 1024)
    const saida = texto
      .split('\n')
      .slice(-Math.max(1, Math.min(linhas, 400)))
      .join('\n')
    const portas = portasDaSaida(ultimasLinhasInteiras(arquivo, 512 * 1024).texto)
    if (portas.join() !== p.portas.join()) this.atualiza(pasta, id, (x) => ({ ...x, portas }))
    return { ...p, portas, saida, bytes: tamanho }
  }

  async para(agente: string, pasta: string, id: string): Promise<Processo> {
    const p = this.lista(agente, pasta).find((x) => x.id === id)
    if (!p) throw new Error('that process does not exist')
    if (p.estado !== 'rodando') return p
    this.atualiza(pasta, id, (x) => ({ ...x, estado: 'parado' }))
    const alvo = process.platform === 'win32' ? p.pid : -p.pid
    try {
      process.kill(alvo, 'SIGTERM')
    } catch {}
    for (let i = 0; i < 50 && vivo(p.pid); i++) await new Promise((r) => setTimeout(r, 100))
    if (vivo(p.pid))
      try {
        process.kill(alvo, 'SIGKILL')
      } catch {}
    if (!this.filhosDestaExecucao.has(id))
      this.atualiza(pasta, id, (x) => ({ ...x, fim: x.fim ?? Date.now() }))
    return this.lista(agente, pasta).find((x) => x.id === id) as Processo
  }

  encerra() {
    for (const filho of this.filhosDestaExecucao.values())
      try {
        process.kill(-filho.pid, 'SIGTERM')
      } catch {}
  }

  async paraTodos(agente: string, pasta: string) {
    for (const p of this.lista(agente, pasta))
      if (p.estado === 'rodando') await this.para(agente, pasta, p.id)
  }
}
