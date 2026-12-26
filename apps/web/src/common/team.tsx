import {
  type Agent,
  canApprove,
  maintainsItem,
  manageAgent,
  type Permission,
  type PermissionContext,
  permissionsOf,
  whoHandles,
} from '@broto/types'
import type { Panel } from '../client/api'
import { api } from '../client/api'
import { go } from '../client/route'
import { current } from '../client/store'
import { noticesNotify, notifyError } from '../primitives/Notices'
import { plural, t } from './i18n'

export function myContext(p: Panel, eu: string): PermissionContext {
  const m = p.membros.find((x) => x.id === eu)
  return {
    cargo: p.cargo,
    cargos: m?.cargos ?? [],
    todos: p.workspace.ajustes.permissoesTodos,
    cargosTime: p.cargosTime,
  }
}

export const myPermissions = (p: Panel): Set<Permission> => new Set(p.permissoes)

export const manage = (p: Panel, eu: string, a: Agent) => manageAgent(eu, a, myPermissions(p))

export const maintains = (p: Panel, eu: string, item: { createdBy?: string }, a: Agent) =>
  maintainsItem(eu, item, a, myPermissions(p))

export const approve = (p: Panel, eu: string, a: Agent) => canApprove(eu, a, p.setores, myPermissions(p))

export const handledBy = (p: Panel, a: Agent) => whoHandles(a, p.setores)

export const personName = (p: Panel, id: string | null | undefined, eu?: string) => {
  if (!id) return null
  if (id === eu) return t('common.team.you')
  return p.membros.find((m) => m.id === id)?.nome ?? t('common.team.someoneLeft')
}

export async function conversationWith(a: Agent) {
  const { ws, painel } = current()
  if (!ws || !painel) return
  try {
    const c =
      painel.conversas.find((x) => x.tipo === 'direct' && x.agenteId === a.id) ??
      (await api.conversaCom(ws, a.id))
    go(`/w/${ws}/c/${c.id}`)
  } catch (e) {
    notifyError(e)
  }
}

export async function changeInBatch(
  agents: Agent[],
  change: Partial<Pick<Agent, 'setorId' | 'responsavelId' | 'respondeA' | 'provedor' | 'modelo' | 'pausado'>>,
  text: (names: string) => string,
) {
  const ws = current().ws
  if (!ws || !agents.length) return
  const fields = Object.keys(change) as (keyof typeof change)[]
  const before = agents.map((a) => ({ id: a.id, ...Object.fromEntries(fields.map((k) => [k, a[k]])) }))
  try {
    const r = await api.lote(
      ws,
      agents.map((a) => ({ id: a.id, ...change })),
    )
    if (r.feitos.length) {
      const names = mergeNames(r.feitos.map((a) => a.nome))
      const done = new Set(r.feitos.map((a) => a.id))
      noticesNotify(text(names), {
        desfazer: async () => {
          await api.lote(
            ws,
            before.filter((x) => done.has(x.id)),
          )
        },
      })
    }
    if (r.recusados.length)
      noticesNotify(
        plural('common.team.refused', r.recusados.length, {
          names: mergeNames(r.recusados.map((x) => x.nome)),
          reason: r.recusados[0]?.motivo ?? '',
        }),
        { erro: true },
      )
    return r
  } catch (e) {
    notifyError(e)
  }
}

export function mergeNames(names: string[]) {
  if (names.length <= 1) return names[0] ?? ''
  if (names.length > 3)
    return t('common.team.andMore', { names: names.slice(0, 2).join(', '), n: names.length - 2 })
  return t('common.team.and', { names: names.slice(0, -1).join(', '), last: names.at(-1) ?? '' })
}

export interface Node {
  agente: Agent
  filhos: Node[]
}
export function tree(agents: Agent[]): Node[] {
  const ids = new Set(agents.map((a) => a.id))
  const by = new Map<string, Agent[]>()
  for (const a of agents) {
    const parent = a.respondeA && ids.has(a.respondeA) ? a.respondeA : ''
    by.set(parent, [...(by.get(parent) ?? []), a])
  }
  const build = (parent: string, seen: Set<string>): Node[] =>
    (by.get(parent) ?? [])
      .filter((a) => !seen.has(a.id))
      .map((a) => ({ agente: a, filhos: build(a.id, new Set([...seen, a.id])) }))
  return build('', new Set())
}

export const isWorking = (a: Agent) => a.estado === 'working' || a.estado === 'thinking'

export { permissionsOf as permissoesDe }
