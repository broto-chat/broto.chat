import { type RefObject, useRef } from 'react'
import { valueKey } from './bridge'
import { useOnMount, useSync } from './internal'

export interface Slot<P> {
  muda(p: Partial<P>): void
  sai(): void
}

export interface Budget<P> {
  entra(request: P, onChange: (alive: boolean) => void): Slot<P>
}

export function useMascotSlot<P>(budget: Budget<P>, request: P, onChange: (alive: boolean) => void) {
  const slot = useRef<Slot<P> | null>(null)
  const initial = useRef(request)
  useOnMount(() => {
    const v = budget.entra(initial.current, onChange)
    slot.current = v
    return () => {
      v.sai()
      slot.current = null
    }
  })
  useSync(() => slot.current?.muda(request), [valueKey(request)])
}

export function useElementDelivery<T>(
  ref: RefObject<T | null>,
  delivery: ((el: T | null) => void) | undefined,
) {
  useSync(() => {
    delivery?.(ref.current)
    return () => delivery?.(null)
  }, [delivery])
}

export function useMascotReactions<A>(
  reactor: { registra(agentId: string, target: A): () => void },
  agentId: string | undefined,
  target: (agentId: string) => A,
) {
  useSync(() => (agentId ? reactor.registra(agentId, target(agentId)) : undefined), [agentId])
}

export function useMascotGestures<A, V>(
  scheduler: { registra(target: A): () => void },
  alive: Set<V>,
  subscription: (() => { vivo: V; alvo: A }) | null,
  keys: readonly unknown[],
) {
  const enabled = subscription !== null
  useSync(() => {
    if (!subscription) return
    const { vivo, alvo } = subscription()
    alive.add(vivo)
    const take = scheduler.registra(alvo)
    return () => {
      alive.delete(vivo)
      take()
    }
  }, [enabled, ...keys])
}

export interface Pointer {
  entra: () => void
  mexe: (x: number, y: number) => void
  sai: () => void
}

export function useElementPointer(
  ref: RefObject<HTMLElement | null>,
  create: (el: HTMLElement) => Pointer | null,
  keys: readonly unknown[],
) {
  useSync(() => {
    const el = ref.current
    const p = el ? create(el) : null
    if (!el || !p) return
    const move = (e: PointerEvent) => p.mexe(e.clientX, e.clientY)
    el.addEventListener('pointerenter', p.entra)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', p.sai)
    return () => {
      p.sai()
      el.removeEventListener('pointerenter', p.entra)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerleave', p.sai)
    }
  }, [ref, ...keys])
}

export const WAIT_FROM_ELEMENT_MS = 120

export function useRequestedReaction(
  reaction: string | undefined,
  reached: (reaction: string) => boolean,
  touch: (reaction: string) => void,
) {
  useSync(() => {
    if (!reaction || !reached(reaction)) return
    const t = setTimeout(() => touch(reaction), WAIT_FROM_ELEMENT_MS)
    return () => clearTimeout(t)
  }, [reaction])
}
