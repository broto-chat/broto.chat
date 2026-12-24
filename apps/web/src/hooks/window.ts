import type { RefObject } from 'react'
import { useOnMount } from './internal'

export const FIRST_FIELD = 'input, textarea, [role="combobox"], button:not(.botao-icone)'

export function useWindowFocus(inbox: RefObject<HTMLElement | null>) {
  useOnMount(() => {
    const before = document.activeElement as HTMLElement | null
    inbox.current?.querySelector<HTMLElement>(FIRST_FIELD)?.focus()
    return () => before?.focus?.()
  })
}
