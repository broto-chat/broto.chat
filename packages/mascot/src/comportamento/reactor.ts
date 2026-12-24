import { REACTIONS } from '../engine/reactions'
import { reducedDefaultMovement } from './environment'
import { swapReaction, type Temperament } from './temperament'

export type Priority = 'evento' | 'ponteiro' | 'ocioso'
const WEIGHT: Record<Priority, number> = { ocioso: 0, ponteiro: 1, evento: 2 }

export const SAME_REACTION_MS = 8000
export const BETWEEN_EVENTS_MS = 1500

export interface InfoReaction {
  id: string
  grupo: string
  duracao: number
}

export interface ReactionTarget {
  el: unknown
  toca: (id: string) => unknown
  temperamento?: () => Temperament | undefined
}

export interface ReactOptions {
  prioridade?: Priority
  so?: unknown
  daPessoa?: boolean
}

export interface ReactorOptions {
  agora?: () => number
  aleatorio?: () => number
  catalogo?: () => readonly InfoReaction[]
  movimentoReduzido?: () => boolean
  set?: (f: () => void, ms: number) => unknown
  clear?: (h: unknown) => void
}

const GROUPS_WITH_REDUCED_MOVEMENT = new Set(['olhar', 'plataforma'])

interface Agent {
  alvos: Map<ReactionTarget, { peso: number; ate: number }>
  porReacao: Map<string, number>
  ultimoEvento: number
  reacaoDaPessoaSeguraEventosAte: number
  pendente?: { reacao: string; opcoes: ReactOptions; timer: unknown }
}

export function createReactor(op: ReactorOptions = {}) {
  const now = op.agora ?? (() => Date.now())
  const random = op.aleatorio ?? Math.random
  const set = op.set ?? ((f, ms) => setTimeout(f, ms))
  const clear = op.clear ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>))
  const reducedMovement = op.movimentoReduzido ?? reducedDefaultMovement
  const catalog =
    op.catalogo ??
    (() =>
      REACTIONS.map(({ id, nome, grupo, quando, duracao, segue }) => ({
        id,
        nome,
        grupo,
        quando,
        duracao,
        segue: !!segue,
      })) as readonly InfoReaction[])

  const agents = new Map<string, Agent>()

  function agent(id: string): Agent {
    let a = agents.get(id)
    if (!a) {
      a = {
        alvos: new Map(),
        porReacao: new Map(),
        ultimoEvento: Number.NEGATIVE_INFINITY,
        reacaoDaPessoaSeguraEventosAte: 0,
      }
      agents.set(id, a)
    }
    return a
  }

  function apply(agentId: string, reaction: string, options: ReactOptions, withoutWindow: boolean): boolean {
    const a = agents.get(agentId)
    if (!a || a.alvos.size === 0) return false
    const priority = options.prioridade ?? 'evento'
    const ofPerson = options.daPessoa === true
    const t0 = now()
    const draw = random()
    let touched = false
    const touchedInThisCall: [string, Priority][] = []
    for (const [target, state] of a.alvos) {
      if (options.so && target.el !== options.so) continue
      const id = swapReaction(target.temperamento?.() ?? empty, reaction, () => draw)
      const info = catalog().find((r) => r.id === id)
      if (!info) {
        target.toca(id)
        touched = true
        continue
      }
      if (reducedMovement() && (priority === 'ocioso' || !GROUPS_WITH_REDUCED_MOVEMENT.has(info.grupo)))
        continue
      const window = withoutWindow ? 0 : BETWEEN_EVENTS_MS - (t0 - a.ultimoEvento)
      const wait = Math.max(window, a.reacaoDaPessoaSeguraEventosAte - t0)
      if (!ofPerson && priority === 'evento' && wait > 0) {
        if (a.pendente) clear(a.pendente.timer)
        const pending = { reacao: reaction, opcoes: options, timer: undefined as unknown }
        pending.timer = set(() => {
          if (a.pendente === pending) a.pendente = undefined
          apply(agentId, reaction, options, true)
        }, wait)
        a.pendente = pending
        return false
      }
      const lastOne = a.porReacao.get(id)
      if (lastOne !== undefined && t0 - lastOne < SAME_REACTION_MS) continue
      if (state.ate > t0 && WEIGHT[priority] < state.peso) continue
      target.toca(id)
      state.peso = WEIGHT[priority]
      state.ate = t0 + info.duracao * 1000
      touchedInThisCall.push([id, priority])
      if (ofPerson)
        a.reacaoDaPessoaSeguraEventosAte = Math.max(
          a.reacaoDaPessoaSeguraEventosAte,
          t0 + info.duracao * 1000,
        )
      touched = true
    }
    for (const [id, p] of touchedInThisCall) {
      a.porReacao.set(id, t0)
      if (p === 'evento') a.ultimoEvento = t0
    }
    return touched
  }

  return {
    registra(agentId: string, target: ReactionTarget): () => void {
      const a = agent(agentId)
      a.alvos.set(target, { peso: 0, ate: 0 })
      return () => {
        a.alvos.delete(target)
        if (a.alvos.size === 0) {
          if (a.pendente) clear(a.pendente.timer)
          agents.delete(agentId)
        }
      }
    },
    reage(agentId: string, reaction: string, options: ReactOptions = {}): boolean {
      return apply(agentId, reaction, options, false)
    },
    ultimoEvento: (agentId: string) => agents.get(agentId)?.ultimoEvento ?? Number.NEGATIVE_INFINITY,
  }
}

const empty: Temperament = {
  intervalo: [10, 20],
  ociosas: {},
  ponteiro: 0,
  jeitoPonteiro: 'segue-ponteiro',
  troca: {},
}

export type Reactor = ReturnType<typeof createReactor>
