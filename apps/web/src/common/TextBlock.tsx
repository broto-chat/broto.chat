import { Fragment, type ReactNode } from 'react'
import { useAppState } from '../client/store'
import { CodeBlock } from './CodeBlock'

export function mentionPattern(agentNames: string[]) {
  const whole = agentNames
    .filter((n) => /\s/.test(n))
    .sort((a, b) => b.length - a.length)
    .map((n) => `@${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\d_-])|`)
    .join('')
  return new RegExp(
    `(\\[\\[[^\\]]+\\]\\]|\\[[^\\]\n]+\\]\\(https?:\\/\\/[^\\s)]+\\)|\\*\\*[^*]+\\*\\*|(?<![\\p{L}\\d])_[^_\\s][^_]*_(?![\\p{L}\\d])|\`[^\`]+\`|https?:\\/\\/[^\\s)]+|${whole}@[\\p{L}\\d_-]+)`,
    'giu',
  )
}

export function TextBlock({
  texto,
  nomes = [],
  agentes,
}: {
  texto: string
  nomes?: string[]
  agentes?: string[]
}) {
  const team = useAppState((e) => e.painel?.agentes)
  const re = mentionPattern(agentes ?? (team ?? []).filter((a) => !a.arquivado).map((a) => a.nome))
  const blocks: ReactNode[] = []
  const lines = texto.replace(/\r/g, '').split('\n')
  let i = 0
  let k = 0
  while (i < lines.length) {
    const l = lines[i] as string
    if (l.startsWith('```')) {
      const body: string[] = []
      const language = l.slice(3).trim()
      i++
      while (i < lines.length && !(lines[i] as string).startsWith('```')) body.push(lines[i++] as string)
      i++
      blocks.push(<CodeBlock key={k++} linguagem={language} codigo={body.join('\n')} />)
      continue
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
      const sorted = /^\s*\d+\./.test(l)
      const items: string[] = []
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i] as string)) {
        items.push((lines[i++] as string).replace(/^\s*([-*]|\d+\.)\s+/, ''))
      }
      const Tag = sorted ? 'ol' : 'ul'
      blocks.push(
        <Tag key={k++}>
          {items.map((t, j) => (
            <li key={j}>{inline(t, nomes, re)}</li>
          ))}
        </Tag>,
      )
      continue
    }
    if (isTable(lines, i)) {
      const cab = cells(l)
      const align = cells(lines[i + 1] as string).map(alignment)
      const body: string[][] = []
      i += 2
      while (i < lines.length && /^\s*\|/.test(lines[i] as string)) body.push(cells(lines[i++] as string))
      blocks.push(
        <div key={k++} className="tabela-md">
          <table>
            <thead>
              <tr>
                {cab.map((c, j) => (
                  <th key={j} style={align[j] ? { textAlign: align[j] } : undefined}>
                    {inline(c, nomes, re)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((line, r) => (
                <tr key={r}>
                  {cab.map((_, j) => (
                    <td key={j} style={align[j] ? { textAlign: align[j] } : undefined}>
                      {inline(line[j] ?? '', nomes, re)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }
    if (/^#{1,3}\s/.test(l)) {
      const level = (l.match(/^#+/)?.[0].length ?? 1) as 1 | 2 | 3
      blocks.push(
        <p key={k++} className={`titulo-md titulo-md-${level}`}>
          {inline(l.replace(/^#+\s/, ''), nomes, re)}
        </p>,
      )
      i++
      continue
    }
    if (/^>\s?/.test(l)) {
      const cit: string[] = []
      while (i < lines.length && /^>\s?/.test(lines[i] as string))
        cit.push((lines[i++] as string).replace(/^>\s?/, ''))
      blocks.push(
        <blockquote key={k++}>
          {cit.map((t, j) => (
            <Fragment key={j}>
              {j > 0 && <br />}
              {inline(t, nomes, re)}
            </Fragment>
          ))}
        </blockquote>,
      )
      continue
    }
    if (!l.trim()) {
      i++
      continue
    }
    const pair: string[] = []
    while (
      i < lines.length &&
      (lines[i] as string).trim() &&
      !/^(```|\s*([-*]|\d+\.)\s|#{1,3}\s|>)/.test(lines[i] as string) &&
      !isTable(lines, i)
    ) {
      pair.push(lines[i++] as string)
    }
    blocks.push(
      <p key={k++}>
        {pair.map((t, j) => (
          <Fragment key={j}>
            {j > 0 && <br />}
            {inline(t, nomes, re)}
          </Fragment>
        ))}
      </p>,
    )
  }
  return <div className="texto">{blocks}</div>
}

export interface TextPiece {
  kind: 'prose' | 'block'
  text: string
}

export function textPieces(text: string): TextPiece[] {
  const lines = text.replace(/\r/g, '').split('\n')
  const pieces: TextPiece[] = []
  let prose: string[] = []
  const closeProse = () => {
    const joined = prose.join('\n').trim()
    if (joined) pieces.push({ kind: 'prose', text: joined })
    prose = []
  }
  let i = 0
  while (i < lines.length) {
    const from = i
    if ((lines[i] as string).startsWith('```')) {
      i++
      while (i < lines.length && !(lines[i] as string).startsWith('```')) i++
      i++
    } else if (isTable(lines, i)) {
      i += 2
      while (i < lines.length && /^\s*\|/.test(lines[i] as string)) i++
    } else {
      prose.push(lines[i++] as string)
      continue
    }
    closeProse()
    pieces.push({ kind: 'block', text: lines.slice(from, i).join('\n') })
  }
  closeProse()
  return pieces
}

function isTable(lines: string[], i: number) {
  const a = lines[i]
  const b = lines[i + 1]
  return (
    a !== undefined &&
    b !== undefined &&
    /^\s*\|.*\|/.test(a) &&
    /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(b)
  )
}

function cells(line: string): string[] {
  const t = line
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '')
  return t.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'))
}

function alignment(sep: string): 'left' | 'center' | 'right' | undefined {
  const s = sep.trim()
  if (s.startsWith(':') && s.endsWith(':')) return 'center'
  if (s.endsWith(':')) return 'right'
  if (s.startsWith(':')) return 'left'
  return undefined
}

const externalHref = (raw: string) => {
  try {
    const url = new URL(raw)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '#'
  } catch {
    return '#'
  }
}

function inline(t: string, names: string[], re: RegExp): ReactNode[] {
  const parts: ReactNode[] = []
  let last = 0
  let k = 0
  for (const m of t.matchAll(re)) {
    const s = m[0]
    if ((m.index ?? 0) > last) parts.push(t.slice(last, m.index))
    if (s.startsWith('[[')) {
      const [target = '', label] = s.slice(2, -2).split('|')
      parts.push(
        <a
          key={k++}
          href={`#wiki-${encodeURIComponent(target.trim())}`}
          data-wiki={target.trim()}
          className="link-wiki"
        >
          {(label ?? target).trim()}
        </a>,
      )
    } else if (s.startsWith('[')) {
      const end = s.indexOf('](')
      parts.push(
        <a
          key={k++}
          href={externalHref(s.slice(end + 2, -1))}
          target="_blank"
          rel="noreferrer"
          title={externalHref(s.slice(end + 2, -1))}
        >
          {s.slice(1, end)}
        </a>,
      )
    } else if (s.startsWith('**')) parts.push(<strong key={k++}>{s.slice(2, -2)}</strong>)
    else if (s.startsWith('_')) parts.push(<em key={k++}>{s.slice(1, -1)}</em>)
    else if (s.startsWith('`')) parts.push(<code key={k++}>{s.slice(1, -1)}</code>)
    else if (s.startsWith('http'))
      parts.push(
        <a key={k++} href={externalHref(s)} target="_blank" rel="noreferrer">
          {s.replace(/^https?:\/\//, '').slice(0, 60)}
        </a>,
      )
    else
      parts.push(
        <span
          key={k++}
          className={names.includes(s.slice(1).toLowerCase()) ? 'mencao mencao-voce' : 'mencao'}
        >
          {s}
        </span>,
      )
    last = (m.index ?? 0) + s.length
  }
  if (last < t.length) parts.push(t.slice(last))
  return parts
}
