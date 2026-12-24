const FIRST_MIN = 40
const FIRST_MAX = 120
const CEILING = 400

function sentences(text: string): string[] {
  const s = new Intl.Segmenter('pt', { granularity: 'sentence' })
  return [...s.segment(text)].map((x) => x.segment.trim()).filter(Boolean)
}

function cutLong(phrase: string, max: number): string[] {
  if (phrase.length <= max) return [phrase]
  const parts: string[] = []
  let rest = phrase
  while (rest.length > max) {
    const window = rest.slice(0, max)
    const cut = Math.max(window.lastIndexOf(', '), window.lastIndexOf('; '), window.lastIndexOf(' '))
    const until = cut > max / 3 ? cut + 1 : max
    parts.push(rest.slice(0, until).trim())
    rest = rest.slice(until).trim()
  }
  if (rest) parts.push(rest)
  return parts
}

export function phrasesForSpeak(text: string): string[] {
  const pieces: string[] = []
  let current = ''
  let limit = FIRST_MAX
  const close = () => {
    if (!current) return
    pieces.push(current)
    limit = Math.min(CEILING, Math.max(limit, current.length * 3))
    current = ''
  }
  for (const phrase of sentences(text).flatMap((f) => cutLong(f, CEILING))) {
    const junto = current ? `${current} ${phrase}` : phrase
    if (current && junto.length > limit) {
      close()
      current = phrase
    } else current = junto
    if (pieces.length === 0 && current.length >= FIRST_MIN) close()
  }
  close()
  return pieces
}
