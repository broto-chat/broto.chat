export function rotaDoAviso(caminho: unknown): string {
  if (typeof caminho !== 'string') return '/'
  const conversa = caminho.match(/^\/w\/[\w-]+\/c\/([\w-]+)/)
  if (conversa) return `/conversa/${conversa[1]}`
  if (/^\/w\/[\w-]+\/caixa\b/.test(caminho)) return '/caixa'
  return '/'
}
