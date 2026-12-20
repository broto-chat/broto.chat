interface Navegador {
  matchMedia?: (q: string) => { matches: boolean }
  document?: { hidden?: boolean }
}

const nav = globalThis as Navegador

export const movimentoReduzidoPadrao = () =>
  typeof nav.matchMedia === 'function' && nav.matchMedia('(prefers-reduced-motion: reduce)').matches

export const abaVisivelPadrao = () => !nav.document?.hidden
