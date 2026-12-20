import { existsSync, lstatSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'

export const pastaDasCopias = (dataDir: string) => join(dataDir, 'copias')

export function nomeDaCopia(agora = Date.now()): string {
  const d = new Date(agora).toISOString()
  return `broto-${d.slice(0, 10)}_${d.slice(11, 19).replaceAll(':', '-')}.db`
}

const NOME_DE_COPIA = /^broto-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.db$/

export interface CopiaNoServidor {
  nome: string
  bytes: number
  em: number
}

export function listaCopias(pasta: string): CopiaNoServidor[] {
  if (!existsSync(pasta)) return []
  return readdirSync(pasta)
    .filter((n) => NOME_DE_COPIA.test(n))
    .map((nome) => {
      const s = statSync(join(pasta, nome))
      return { nome, bytes: s.size, em: s.mtimeMs }
    })
    .sort((a, b) => b.em - a.em)
}

export function apagaCopiasAntigas(pasta: string, manter: number): { apagadas: number; bytes: number } {
  const velhas = listaCopias(pasta).slice(Math.max(1, manter))
  for (const c of velhas) rmSync(join(pasta, c.nome), { force: true })
  return { apagadas: velhas.length, bytes: velhas.reduce((n, c) => n + c.bytes, 0) }
}

export function tamanhoDaPasta(pasta: string, limite = 200_000): { bytes: number; completo: boolean } {
  let bytes = 0
  let vistos = 0
  const pilha = [pasta]
  while (pilha.length) {
    const atual = pilha.pop() as string
    let nomes: string[]
    try {
      nomes = readdirSync(atual)
    } catch {
      continue
    }
    for (const n of nomes) {
      if (++vistos > limite) return { bytes, completo: false }
      const caminho = join(atual, n)
      try {
        const s = lstatSync(caminho)
        if (s.isDirectory()) pilha.push(caminho)
        else if (s.isFile()) bytes += s.size
      } catch {}
    }
  }
  return { bytes, completo: true }
}

export interface OcupacaoDoServidor {
  partes: {
    id: 'banco' | 'copias' | 'arquivos' | 'agentes' | 'voz' | 'outros'
    nome: string
    bytes: number
  }[]
  copiasAntigas: number
  completo: boolean
}

export function ocupacao(dataDir: string): OcupacaoDoServidor {
  const conhecidas: [OcupacaoDoServidor['partes'][number]['id'], string, string][] = [
    ['copias', 'Cópias do banco', 'copias'],
    ['arquivos', 'Arquivos das conversas', 'anexos'],
    ['agentes', 'Pastas dos agentes', 'agentes'],
    ['voz', 'Modelos de voz', 'voz'],
  ]
  let completo = true
  const partes: OcupacaoDoServidor['partes'] = []
  let banco = 0
  for (const f of ['broto.db', 'broto.db-wal', 'broto.db-shm'])
    try {
      banco += statSync(join(dataDir, f)).size
    } catch {}
  partes.push({ id: 'banco', nome: 'Banco', bytes: banco })
  for (const [id, nome, pasta] of conhecidas) {
    const t = tamanhoDaPasta(join(dataDir, pasta))
    completo &&= t.completo
    partes.push({ id, nome, bytes: t.bytes })
  }
  const total = tamanhoDaPasta(dataDir)
  completo &&= total.completo
  const somadas = partes.reduce((n, p) => n + p.bytes, 0)
  partes.push({ id: 'outros', nome: 'Outros', bytes: Math.max(0, total.bytes - somadas) })
  const copiasAntigas = listaCopias(pastaDasCopias(dataDir))
    .slice(2)
    .reduce((n, c) => n + c.bytes, 0)
  return { partes: partes.sort((a, b) => b.bytes - a.bytes), copiasAntigas, completo }
}
