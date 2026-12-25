import {
  type Access,
  type Action,
  type Agent,
  type AutonomyLayers,
  categoryOf,
  type Department,
  englishTool,
  englishToolList,
  type Workspace,
} from '@broto/types'
import type { Tool } from './tools/common'
import { GROUPS } from './tools/index'

export const TOOLS: Tool[] = GROUPS.flat()

export const tool = (name: string) => TOOLS.find((f) => f.nome === englishTool(name))

export const askPerson = (name: string) => TOOLS.some((f) => f.nome === englishTool(name) && f.pedePessoa)

export function available(accesses: Record<string, Access>): Tool[] {
  return TOOLS.filter((f) => {
    const a = accesses[f.grupo] ?? 'none'
    return a === 'write' || (a === 'read' && f.nivel === 'read')
  })
}

export const actionOf = (f: Tool, args: Record<string, unknown>): Action => ({
  ferramenta: f.nome,
  categoria: f.categoria ?? categoryOf({ nome: f.nome, grupo: f.grupo, doApp: f.grupo.startsWith('app') }),
  risco: f.risco(args),
  nivel: f.nivel,
  ...(f.pedePessoa ? { pedePessoa: true } : {}),
})

export function validAlways(list: string[], kit: Tool[]): string[] {
  const apps = new Map(kit.filter((f) => f.impressao).map((f) => [f.nome, f.impressao]))
  return englishToolList(list).flatMap((e) => {
    const i = e.indexOf('@')
    if (i < 0) return apps.has(e) ? [] : [e]
    const name = e.slice(0, i)
    return apps.get(name) === e.slice(i + 1) ? [name] : []
  })
}

export function layersOf(
  agent: Agent,
  ws: Workspace,
  department: Department | null,
  kit: Tool[] = [],
): AutonomyLayers {
  return {
    workspace: ws.ajustes.autonomia,
    setor: department ? { nome: department.nome, politica: department.autonomia } : null,
    agente: {
      nome: agent.nome,
      politica: agent.autonomia,
      sempreAprovado: validAlways(agent.sempreAprovado, kit),
    },
  }
}
