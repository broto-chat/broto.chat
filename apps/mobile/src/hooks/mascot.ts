import { useSync } from './internal'

export function useMascotConfig<C extends Record<string, unknown>>(apply: (c: C) => void, config: C) {
  useSync(() => apply(config), Object.values(config))
}

export function useMascotReactions<A>(
  register: (agentId: string, target: A) => () => void,
  agentId: string | undefined,
  key: object,
  target: (agentId: string) => A,
) {
  useSync(() => (agentId ? register(agentId, target(agentId)) : undefined), [agentId, key])
}

export interface Gestures<A> {
  registra(target: A): () => void
  marcaVivo(key: object, agentId: string): () => void
}

export function useMascotGestures<A>(
  gestures: Gestures<A>,
  agentId: string | null,
  key: object,
  target: (agentId: string) => A,
  keys: readonly unknown[] = [],
) {
  useSync(() => {
    if (!agentId) return
    const take = gestures.marcaVivo(key, agentId)
    const exit = gestures.registra(target(agentId))
    return () => {
      take()
      exit()
    }
  }, [agentId, key, ...keys])
}

export function useRequestedReaction(reaction: string | undefined, touch: (r: string) => void) {
  useSync(() => {
    if (reaction) touch(reaction)
  }, [reaction])
}
