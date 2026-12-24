import { type RefObject, useEffect, useEffectEvent } from 'react'

export type EventTargetInfo = 'janela' | 'documento' | RefObject<EventTarget | null>

export interface EventOptions {
  captura?: boolean
  ligado?: boolean
}

export function targetOf(target: EventTargetInfo): EventTarget | null {
  if (target === 'janela') return typeof window === 'undefined' ? null : window
  if (target === 'documento') return typeof document === 'undefined' ? null : document
  return target.current
}

export function sign(target: EventTarget | null, type: string, f: (e: Event) => void, capture = false) {
  if (!target) return () => {}
  target.addEventListener(type, f, capture)
  return () => target.removeEventListener(type, f, capture)
}

export function useEvent<K extends keyof WindowEventMap>(
  target: 'janela',
  type: K,
  f: (e: WindowEventMap[K]) => void,
  options?: EventOptions,
): void
export function useEvent<K extends keyof DocumentEventMap>(
  target: 'documento',
  type: K,
  f: (e: DocumentEventMap[K]) => void,
  options?: EventOptions,
): void
export function useEvent<K extends keyof HTMLElementEventMap>(
  target: RefObject<HTMLElement | null>,
  type: K,
  f: (e: HTMLElementEventMap[K]) => void,
  options?: EventOptions,
): void
export function useEvent(
  target: EventTargetInfo,
  type: string,
  f: (e: Event) => void,
  options?: EventOptions,
): void
export function useEvent(
  target: EventTargetInfo,
  type: string,
  f: (e: Event) => void,
  { captura = false, ligado = true }: EventOptions = {},
) {
  const handle = useEffectEvent((e: Event) => f(e))
  useEffect(() => {
    if (!ligado) return
    return sign(targetOf(target), type, (e) => handle(e), captura)
  }, [target, type, captura, ligado])
}
