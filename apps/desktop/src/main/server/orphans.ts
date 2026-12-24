import { sep } from 'node:path'

export interface Process {
  pid: number
  pai: number
  comando: string
}

const NAMES = ['broto-servidor', 'broto-maquina']

export function psList(output: string): Process[] {
  const list: Process[] = []
  for (const line of output.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(line)
    if (m) list.push({ pid: Number(m[1]), pai: Number(m[2]), comando: (m[3] as string).trim() })
  }
  return list
}

export function tasklistList(output: string): Process[] {
  const list: Process[] = []
  for (const line of output.split(/\r?\n/)) {
    const m = /^"([^"]+)","(\d+)"/.exec(line)
    if (m) list.push({ pid: Number(m[2]), pai: 0, comando: m[1] as string })
  }
  return list
}

export function orphans(
  processes: readonly Process[],
  o: { pasta: string; eu: number; anotados: ReadonlySet<number> },
): number[] {
  const folder = o.pasta.endsWith(sep) ? o.pasta : `${o.pasta}${sep}`
  return processes
    .filter((p) => p.pid !== o.eu && p.pai !== o.eu)
    .filter((p) => {
      if (p.comando.startsWith(folder)) return NAMES.some((n) => p.comando.slice(folder.length).startsWith(n))
      return o.anotados.has(p.pid) && NAMES.some((n) => p.comando.toLowerCase() === `${n}.exe`)
    })
    .map((p) => p.pid)
}
