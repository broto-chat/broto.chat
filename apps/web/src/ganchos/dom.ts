import {
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from 'react'

export function signMedia(q: string, notify: () => void) {
  if (typeof matchMedia !== 'function') return () => {}
  const m = matchMedia(q)
  m.addEventListener('change', notify)
  return () => m.removeEventListener('change', notify)
}

export const mediaMatches = (q: string) => typeof matchMedia === 'function' && matchMedia(q).matches

export function useMedia(q: string) {
  const sign = useCallback((notify: () => void) => signMedia(q, notify), [q])
  return useSyncExternalStore(
    sign,
    () => mediaMatches(q),
    () => false,
  )
}

export function useVisible(
  ref: RefObject<Element | null>,
  initial = true,
  onChange?: (visible: boolean) => void,
) {
  const [visible, setVisible] = useState(initial)
  const notify = useEffectEvent((v: boolean) => {
    setVisible(v)
    onChange?.(v)
  })
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const o = new IntersectionObserver((es) => {
      for (const e of es) notify(e.isIntersecting)
    })
    o.observe(el)
    return () => o.disconnect()
  }, [ref])
  return visible
}

export function useOnResize(ref: RefObject<Element | null>, f: () => void, keys: readonly unknown[]) {
  const measure = useEffectEvent(f)
  useLayoutEffect(() => {
    measure()
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const o = new ResizeObserver(() => measure())
    o.observe(el)
    return () => o.disconnect()
  }, [ref, ...keys])
}

export function adjustHeight(el: HTMLElement | null, maximum?: number) {
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${maximum === undefined ? el.scrollHeight : Math.min(el.scrollHeight, maximum)}px`
}

export function useTextHeight(ref: RefObject<HTMLElement | null>, value: unknown, maximum?: number) {
  useLayoutEffect(() => {
    void value
    adjustHeight(ref.current, maximum)
  }, [ref, value, maximum])
}

type Target<T> = () => T | null | undefined

export function useFocus(target: Target<HTMLElement>, keys: readonly unknown[]) {
  const find = useEffectEvent(target)
  useEffect(() => {
    find()?.focus()
  }, [...keys])
}

const isList = (x: Element | Iterable<Element>): x is Iterable<Element> => Symbol.iterator in x

export const listOf = (x: Element | Iterable<Element> | null | undefined): Element[] =>
  !x ? [] : isList(x) ? [...x] : [x]

export function useScrollUntil(
  target: Target<Element | Iterable<Element>>,
  keys: readonly unknown[],
  options?: ScrollIntoViewOptions,
) {
  const find = useEffectEvent(target)
  const how = useEffectEvent(() => options)
  useEffect(() => {
    for (const el of listOf(find())) el.scrollIntoView(how())
  }, [...keys])
}

export function useAttribute(
  target: Target<Element>,
  name: string,
  value: string | null,
  keys: readonly unknown[],
) {
  const find = useEffectEvent(target)
  useEffect(() => {
    const el = find()
    if (!el) return
    if (value === null) el.removeAttribute(name)
    else el.setAttribute(name, value)
  }, [name, value, ...keys])
}

export const endNear = (
  el: { scrollHeight: number; scrollTop: number; clientHeight: number },
  slack: number,
) => el.scrollHeight - el.scrollTop - el.clientHeight < slack

export function useFollowEnd(ref: RefObject<HTMLElement | null>, total: number, slack = 160) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !total) return
    if (endNear(el, slack)) el.scrollTop = el.scrollHeight
  }, [ref, total, slack])
}
