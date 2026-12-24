const INVENTED_ALSO_AT_SPEECH_END = [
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

const INVENTED = [
  ...INVENTED_ALSO_AT_SPEECH_END,
  'subtitulos realizados por la comunidad de amara org',
  'you',
  'thank you',
  'obrigado',
  'tchau',
]

const SPLIT_WORDS = /[\s\-\u2013\u2014]+/

const normalize = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

export function clearTranscript(text: string): string {
  let t = text.replace(/[♪♫]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!t) return ''
  if (INVENTED.includes(normalize(t))) return ''
  t = t.replace(/(\b[^.!?]{1,40}?[.!?,]?\s)(?:\1){3,}/giu, '$1').trim()
  for (const f of INVENTED_ALSO_AT_SPEECH_END) {
    const n = normalize(t)
    if (n.endsWith(` ${f}`) && n.length > f.length + 10) {
      const phraseWords = f.split(' ').length
      t = t
        .split(/\s+/)
        .slice(0, -phraseWords)
        .join(' ')
        .replace(/[,;:]$/, '')
        .trim()
      break
    }
  }
  return t
}

export function sideContext(
  snippets: { quem: string; inicioMs: number; texto: string }[],
  who: string,
  beforeOf: number,
  limit = 220,
): string {
  const previous = snippets
    .filter((t) => t.quem === who && t.inicioMs < beforeOf)
    .sort((a, b) => a.inicioMs - b.inicioMs)
    .map((t) => t.texto)
    .join(' ')
  if (previous.length <= limit) return previous
  const cut = previous.slice(-limit)
  return cut.slice(cut.indexOf(' ') + 1)
}

export function stripEcho(microphone: string, system: string): string | null {
  const original = microphone.split(SPLIT_WORDS).filter(Boolean)
  const a = original.map(normalize)
  const b = system.split(SPLIT_WORDS).map(normalize).filter(Boolean)
  if (!a.length || !b.length) return microphone.trim() || null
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
  const exit = new Array<boolean>(n).fill(false)
  for (let i = 0; i < n; ) {
    if (!casada[i]) {
      i++
      continue
    }
    let f = i
    while (f + 1 < n && casada[f + 1]) f++
    if (f > i) for (let k = i; k <= f; k++) exit[k] = true
    i = f + 1
  }
  const rest = original.filter((_, i) => !exit[i])
  const withContent = rest.filter((p) => normalize(p).length > 0)
  if (!withContent.length) return null
  if (withContent.length < 2 && original.length >= 4) return null
  return (
    rest
      .join(' ')
      .replace(/^[,.;:!?\s]+/, '')
      .trim() || null
  )
}

export function worthRotating(old: { texto: string }[], fresh: { texto: string }[]): boolean {
  const a = old.reduce((n, t) => n + t.texto.length, 0)
  const b = fresh.reduce((n, t) => n + t.texto.length, 0)
  return !(b < a * 0.5 && a - b >= 200)
}
