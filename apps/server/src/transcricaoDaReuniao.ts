const INVENTADAS_TAMBEM_NO_FIM_DA_FALA = [
  'legendas pela comunidade amara org',
  'legendas pela comunidade amara',
  'legenda adriana zanotto',
  'obrigado por assistir',
  'obrigada por assistir',
  'obrigado por assistirem',
  'inscreva se no canal',
  'se inscreva no canal',
  'ate a proxima',
  'transcricao e legendas',
  'thank you for watching',
  'thanks for watching',
  'please subscribe',
  'subtitles by the amara org community',
  'gracias por ver',
]

const INVENTADAS = [
  ...INVENTADAS_TAMBEM_NO_FIM_DA_FALA,
  'subtitulos realizados por la comunidad de amara org',
  'you',
  'thank you',
  'obrigado',
  'tchau',
]

const SEPARA_PALAVRAS = /[\s\-\u2013\u2014]+/

const normaliza = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

export function limpaTranscricao(texto: string): string {
  let t = texto.replace(/[♪♫]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!t) return ''
  if (INVENTADAS.includes(normaliza(t))) return ''
  t = t.replace(/(\b[^.!?]{1,40}?[.!?,]?\s)(?:\1){3,}/giu, '$1').trim()
  for (const f of INVENTADAS_TAMBEM_NO_FIM_DA_FALA) {
    const n = normaliza(t)
    if (n.endsWith(` ${f}`) && n.length > f.length + 10) {
      const palavrasDaFrase = f.split(' ').length
      t = t
        .split(/\s+/)
        .slice(0, -palavrasDaFrase)
        .join(' ')
        .replace(/[,;:]$/, '')
        .trim()
      break
    }
  }
  return t
}

export function contextoDoLado(
  trechos: { quem: string; inicioMs: number; texto: string }[],
  quem: string,
  antesDe: number,
  limite = 220,
): string {
  const anteriores = trechos
    .filter((t) => t.quem === quem && t.inicioMs < antesDe)
    .sort((a, b) => a.inicioMs - b.inicioMs)
    .map((t) => t.texto)
    .join(' ')
  if (anteriores.length <= limite) return anteriores
  const corte = anteriores.slice(-limite)
  return corte.slice(corte.indexOf(' ') + 1)
}

export function tiraEco(microfone: string, sistema: string): string | null {
  const original = microfone.split(SEPARA_PALAVRAS).filter(Boolean)
  const a = original.map(normaliza)
  const b = sistema.split(SEPARA_PALAVRAS).map(normaliza).filter(Boolean)
  if (!a.length || !b.length) return microfone.trim() || null
  const n = a.length
  const m = b.length
  const tab: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      tab[i]![j] =
        a[i] && a[i] === b[j]
          ? (tab[i + 1]![j + 1] ?? 0) + 1
          : Math.max(tab[i + 1]![j] ?? 0, tab[i]![j + 1] ?? 0)
  const casada = new Array<boolean>(n).fill(false)
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (a[i] && a[i] === b[j]) {
      casada[i] = true
      i++
      j++
    } else if ((tab[i + 1]![j] ?? 0) >= (tab[i]![j + 1] ?? 0)) i++
    else j++
  }
  const sai = new Array<boolean>(n).fill(false)
  for (let i = 0; i < n; ) {
    if (!casada[i]) {
      i++
      continue
    }
    let f = i
    while (f + 1 < n && casada[f + 1]) f++
    if (f > i) for (let k = i; k <= f; k++) sai[k] = true
    i = f + 1
  }
  const resto = original.filter((_, i) => !sai[i])
  const comConteudo = resto.filter((p) => normaliza(p).length > 0)
  if (!comConteudo.length) return null
  if (comConteudo.length < 2 && original.length >= 4) return null
  return (
    resto
      .join(' ')
      .replace(/^[,.;:!?\s]+/, '')
      .trim() || null
  )
}

export function valeTrocar(antiga: { texto: string }[], nova: { texto: string }[]): boolean {
  const a = antiga.reduce((n, t) => n + t.texto.length, 0)
  const b = nova.reduce((n, t) => n + t.texto.length, 0)
  return !(b < a * 0.5 && a - b >= 200)
}
