import { sep } from 'node:path'

export interface Processo {
  pid: number
  pai: number
  comando: string
}

const NOMES = ['broto-servidor', 'broto-maquina']

export function listaDoPs(saida: string): Processo[] {
  const lista: Processo[] = []
  for (const linha of saida.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(linha)
    if (m) lista.push({ pid: Number(m[1]), pai: Number(m[2]), comando: (m[3] as string).trim() })
  }
  return lista
}

export function listaDoTasklist(saida: string): Processo[] {
  const lista: Processo[] = []
  for (const linha of saida.split(/\r?\n/)) {
    const m = /^"([^"]+)","(\d+)"/.exec(linha)
    if (m) lista.push({ pid: Number(m[2]), pai: 0, comando: m[1] as string })
  }
  return lista
}

export function orfaos(
  processos: readonly Processo[],
  o: { pasta: string; eu: number; anotados: ReadonlySet<number> },
): number[] {
  const pasta = o.pasta.endsWith(sep) ? o.pasta : `${o.pasta}${sep}`
  return processos
    .filter((p) => p.pid !== o.eu && p.pai !== o.eu)
    .filter((p) => {
      if (p.comando.startsWith(pasta)) return NOMES.some((n) => p.comando.slice(pasta.length).startsWith(n))
      return o.anotados.has(p.pid) && NOMES.some((n) => p.comando.toLowerCase() === `${n}.exe`)
    })
    .map((p) => p.pid)
}
