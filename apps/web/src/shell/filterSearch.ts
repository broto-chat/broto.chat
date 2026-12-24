export function searchFilters(q: string): { texto: string; de?: string; em?: string } {
  let from: string | undefined
  let at: string | undefined
  const text = q
    .replace(/(^|\s)(de|em):(#?[\p{L}\p{N}._-]+)/giu, (_, ini: string, k: string, v: string) => {
      if (k.toLowerCase() === 'de') from = v.toLowerCase()
      else at = v.replace(/^#/, '').toLowerCase()
      return ini
    })
    .replace(/\s+/g, ' ')
    .trim()
  return { texto: text, ...(from ? { de: from } : {}), ...(at ? { em: at } : {}) }
}

export function byName<T extends { nome: string }>(list: T[], part: string): T | undefined {
  const without = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const p = without(part)
  return list.find((x) => without(x.nome) === p) ?? list.find((x) => without(x.nome).startsWith(p))
}

const START = String.fromCharCode(2)
const END = String.fromCharCode(3)

export function snippetPieces(snippet: string): { texto: string; achado: boolean }[] {
  const r: { texto: string; achado: boolean }[] = []
  for (const [i, part] of snippet.split(new RegExp(`[${START}${END}]`)).entries())
    if (part) r.push({ texto: part, achado: i % 2 === 1 })
  return r
}
