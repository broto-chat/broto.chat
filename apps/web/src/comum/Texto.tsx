import { Fragment, type ReactNode } from 'react'
import { BlocoCodigo } from './BlocoCodigo'

export function Texto({ texto, nomes = [] }: { texto: string; nomes?: string[] }) {
  const blocos: ReactNode[] = []
  const linhas = texto.replace(/\r/g, '').split('\n')
  let i = 0
  let k = 0
  while (i < linhas.length) {
    const l = linhas[i] as string
    if (l.startsWith('```')) {
      const corpo: string[] = []
      const linguagem = l.slice(3).trim()
      i++
      while (i < linhas.length && !(linhas[i] as string).startsWith('```')) corpo.push(linhas[i++] as string)
      i++
      blocos.push(<BlocoCodigo key={k++} linguagem={linguagem} codigo={corpo.join('\n')} />)
      continue
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
      const ordenada = /^\s*\d+\./.test(l)
      const itens: string[] = []
      while (i < linhas.length && /^\s*([-*]|\d+\.)\s+/.test(linhas[i] as string)) {
        itens.push((linhas[i++] as string).replace(/^\s*([-*]|\d+\.)\s+/, ''))
      }
      const Tag = ordenada ? 'ol' : 'ul'
      blocos.push(
        <Tag key={k++}>
          {itens.map((t, j) => (
            <li key={j}>{inline(t, nomes)}</li>
          ))}
        </Tag>,
      )
      continue
    }
    if (ehTabela(linhas, i)) {
      const cab = celulas(l)
      const alinha = celulas(linhas[i + 1] as string).map(alinhamento)
      const corpo: string[][] = []
      i += 2
      while (i < linhas.length && /^\s*\|/.test(linhas[i] as string))
        corpo.push(celulas(linhas[i++] as string))
      blocos.push(
        <div key={k++} className="tabela-md">
          <table>
            <thead>
              <tr>
                {cab.map((c, j) => (
                  <th key={j} style={alinha[j] ? { textAlign: alinha[j] } : undefined}>
                    {inline(c, nomes)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {corpo.map((linha, r) => (
                <tr key={r}>
                  {cab.map((_, j) => (
                    <td key={j} style={alinha[j] ? { textAlign: alinha[j] } : undefined}>
                      {inline(linha[j] ?? '', nomes)}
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
      const nivel = (l.match(/^#+/)?.[0].length ?? 1) as 1 | 2 | 3
      blocos.push(
        <p key={k++} className={`titulo-md titulo-md-${nivel}`}>
          {inline(l.replace(/^#+\s/, ''), nomes)}
        </p>,
      )
      i++
      continue
    }
    if (/^>\s?/.test(l)) {
      const cit: string[] = []
      while (i < linhas.length && /^>\s?/.test(linhas[i] as string))
        cit.push((linhas[i++] as string).replace(/^>\s?/, ''))
      blocos.push(
        <blockquote key={k++}>
          {cit.map((t, j) => (
            <Fragment key={j}>
              {j > 0 && <br />}
              {inline(t, nomes)}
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
    const par: string[] = []
    while (
      i < linhas.length &&
      (linhas[i] as string).trim() &&
      !/^(```|\s*([-*]|\d+\.)\s|#{1,3}\s|>)/.test(linhas[i] as string) &&
      !ehTabela(linhas, i)
    ) {
      par.push(linhas[i++] as string)
    }
    blocos.push(
      <p key={k++}>
        {par.map((t, j) => (
          <Fragment key={j}>
            {j > 0 && <br />}
            {inline(t, nomes)}
          </Fragment>
        ))}
      </p>,
    )
  }
  return <div className="texto">{blocos}</div>
}

function ehTabela(linhas: string[], i: number) {
  const a = linhas[i]
  const b = linhas[i + 1]
  return (
    a !== undefined &&
    b !== undefined &&
    /^\s*\|.*\|/.test(a) &&
    /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(b)
  )
}

function celulas(linha: string): string[] {
  const t = linha
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '')
  return t.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'))
}

function alinhamento(sep: string): 'left' | 'center' | 'right' | undefined {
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

function inline(t: string, nomes: string[]): ReactNode[] {
  const partes: ReactNode[] = []
  const re =
    /(\[\[[^\]]+\]\]|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|\*\*[^*]+\*\*|(?<![\p{L}\d])_[^_\s][^_]*_(?![\p{L}\d])|`[^`]+`|https?:\/\/[^\s)]+|@[\p{L}\d_-]+)/gu
  let ultimo = 0
  let k = 0
  for (const m of t.matchAll(re)) {
    const s = m[0]
    if ((m.index ?? 0) > ultimo) partes.push(t.slice(ultimo, m.index))
    if (s.startsWith('[[')) {
      const [alvo = '', rotulo] = s.slice(2, -2).split('|')
      partes.push(
        <a
          key={k++}
          href={`#wiki-${encodeURIComponent(alvo.trim())}`}
          data-wiki={alvo.trim()}
          className="link-wiki"
        >
          {(rotulo ?? alvo).trim()}
        </a>,
      )
    } else if (s.startsWith('[')) {
      const fim = s.indexOf('](')
      partes.push(
        <a
          key={k++}
          href={externalHref(s.slice(fim + 2, -1))}
          target="_blank"
          rel="noreferrer"
          title={externalHref(s.slice(fim + 2, -1))}
        >
          {s.slice(1, fim)}
        </a>,
      )
    } else if (s.startsWith('**')) partes.push(<strong key={k++}>{s.slice(2, -2)}</strong>)
    else if (s.startsWith('_')) partes.push(<em key={k++}>{s.slice(1, -1)}</em>)
    else if (s.startsWith('`')) partes.push(<code key={k++}>{s.slice(1, -1)}</code>)
    else if (s.startsWith('http'))
      partes.push(
        <a key={k++} href={externalHref(s)} target="_blank" rel="noreferrer">
          {s.replace(/^https?:\/\//, '').slice(0, 60)}
        </a>,
      )
    else
      partes.push(
        <span
          key={k++}
          className={nomes.includes(s.slice(1).toLowerCase()) ? 'mencao mencao-voce' : 'mencao'}
        >
          {s}
        </span>,
      )
    ultimo = (m.index ?? 0) + s.length
  }
  if (ultimo < t.length) partes.push(t.slice(ultimo))
  return partes
}
