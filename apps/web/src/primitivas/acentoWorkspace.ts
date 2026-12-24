import { themeAccent } from '@broto/tokens'
import { useEstiloNaPagina } from '../ganchos/estilo'

export function cssDoAcento(hex: string | null | undefined): string {
  if (!hex) return ''
  const e = themeAccent(hex, 'escuro')
  const c = themeAccent(hex, 'claro')
  const vars = (t: { acento: string; sobreAcento: string }) =>
    `--acento: ${t.acento}; --sobre-acento: ${t.sobreAcento};`
  return [
    `:root, [data-tema="escuro"] { ${vars(e)} }`,
    `[data-tema="claro"] { ${vars(c)} }`,
    `@media (prefers-color-scheme: light) { :root:not([data-tema]) { ${vars(c)} } }`,
  ].join('\n')
}

export function useAcentoDoWorkspace(hex: string | null | undefined) {
  useEstiloNaPagina('acento-workspace', cssDoAcento(hex) || null)
}
