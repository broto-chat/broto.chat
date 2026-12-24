import { clearAgentData, type TeamModel } from '@broto/types'

export type ErroNome = 'empty' | 'taken' | 'invalid'

export interface Linha {
  modelo: string
  nome: string
  ligado: boolean
}

export const temNome = (nomes: string[], nome: string) =>
  nomes.some((n) => n.toLowerCase() === nome.trim().toLowerCase())

export const linhasDoModelo = (m: TeamModel): Linha[] =>
  m.membros.map((x) => ({ modelo: x.nome, nome: x.nome, ligado: true }))

export const timeCompleto = (m: TeamModel, nomes: string[]) => m.membros.every((x) => temNome(nomes, x.nome))

export const entra = (l: Linha, nomes: string[]) => l.ligado && !temNome(nomes, l.modelo)

export function erroDoNome(linhas: Linha[], i: number, nomes: string[]): ErroNome | null {
  const linha = linhas[i]
  if (!linha || !entra(linha, nomes)) return null
  const nome = linha.nome.trim()
  if (!nome) return 'empty'
  const outras = linhas.filter((l, j) => j !== i && entra(l, nomes)).map((l) => l.nome)
  if (temNome(nomes, nome) || temNome(outras, nome)) return 'taken'
  try {
    clearAgentData({ nome })
  } catch {
    return 'invalid'
  }
  return null
}
