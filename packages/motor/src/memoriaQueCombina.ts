export const normalizaParaBusca = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

export function termosDaBusca(t: string, minimo = 3) {
  return [...new Set(normalizaParaBusca(t).split(' '))].filter((x) => x.length >= minimo)
}

export function memoriasQueCombinam(
  textos: string[],
  consulta: string,
  o: { limite: number; termosMinimos?: number; tamanhoDoTermo?: number },
) {
  const termos = termosDaBusca(consulta, o.tamanhoDoTermo ?? 3)
  if (!termos.length) return []
  return textos
    .map((texto, i) => {
      const palavras = new Set(normalizaParaBusca(texto).split(' '))
      return {
        texto,
        i,
        n: termos.filter((t) => palavras.has(t) || [...palavras].some((p) => p.startsWith(t))).length,
      }
    })
    .filter((x) => x.n >= (o.termosMinimos ?? 1))
    .sort((a, b) => b.n - a.n || b.i - a.i)
    .slice(0, o.limite)
    .map((x) => x.texto)
}
