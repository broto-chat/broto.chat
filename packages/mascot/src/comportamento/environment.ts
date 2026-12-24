interface Browser {
  matchMedia?: (q: string) => { matches: boolean }
  document?: { hidden?: boolean }
}

const nav = globalThis as Browser

export const reducedDefaultMovement = () =>
  typeof nav.matchMedia === 'function' && nav.matchMedia('(prefers-reduced-motion: reduce)').matches

export const visibleDefaultTab = () => !nav.document?.hidden
