export const normalizeForSearch = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

export function searchTerms(t: string, minimum = 3) {
  return [...new Set(normalizeForSearch(t).split(' '))].filter((x) => x.length >= minimum)
}

export function thatMemoriesMatch(
  texts: string[],
  query: string,
  o: { limite: number; termosMinimos?: number; tamanhoDoTermo?: number },
) {
  const terms = searchTerms(query, o.tamanhoDoTermo ?? 3)
  if (!terms.length) return []
  return texts
    .map((text, i) => {
      const words = new Set(normalizeForSearch(text).split(' '))
      return {
        texto: text,
        i,
        n: terms.filter((t) => words.has(t) || [...words].some((p) => p.startsWith(t))).length,
      }
    })
    .filter((x) => x.n >= (o.termosMinimos ?? 1))
    .sort((a, b) => b.n - a.n || b.i - a.i)
    .slice(0, o.limite)
    .map((x) => x.texto)
}
