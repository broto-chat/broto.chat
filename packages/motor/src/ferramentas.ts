import {
  type Access,
  type Action,
  type Agent,
  type AutonomyLayers,
  categoryOf,
  type Department,
  type Workspace,
} from '@broto/tipos'
import type { Ferramenta } from './ferramentas/comum'
import { GRUPOS } from './ferramentas/indice'

export const FERRAMENTAS: Ferramenta[] = GRUPOS.flat()

export const ferramenta = (nome: string) => FERRAMENTAS.find((f) => f.nome === nome)

export const pedeUmaPessoa = (nome: string) => FERRAMENTAS.some((f) => f.nome === nome && f.pedePessoa)

export function disponiveis(acessos: Record<string, Access>): Ferramenta[] {
  return FERRAMENTAS.filter((f) => {
    const a = acessos[f.grupo] ?? 'nenhum'
    return a === 'escrever' || (a === 'ler' && f.nivel === 'ler')
  })
}

export const acaoDe = (f: Ferramenta, args: Record<string, unknown>): Action => ({
  ferramenta: f.nome,
  categoria: f.categoria ?? categoryOf({ nome: f.nome, grupo: f.grupo, doApp: f.grupo.startsWith('app') }),
  risco: f.risco(args),
  nivel: f.nivel,
  ...(f.pedePessoa ? { pedePessoa: true } : {}),
})

export function sempreValido(lista: string[], kit: Ferramenta[]): string[] {
  const apps = new Map(kit.filter((f) => f.impressao).map((f) => [f.nome, f.impressao]))
  return lista.flatMap((e) => {
    const i = e.indexOf('@')
    if (i < 0) return apps.has(e) ? [] : [e]
    const nome = e.slice(0, i)
    return apps.get(nome) === e.slice(i + 1) ? [nome] : []
  })
}

export function camadasDe(
  agente: Agent,
  ws: Workspace,
  setor: Department | null,
  kit: Ferramenta[] = [],
): AutonomyLayers {
  return {
    workspace: ws.ajustes.autonomia,
    setor: setor ? { nome: setor.nome, politica: setor.autonomia } : null,
    agente: {
      nome: agente.nome,
      politica: agente.autonomia,
      sempreAprovado: sempreValido(agente.sempreAprovado, kit),
    },
  }
}
