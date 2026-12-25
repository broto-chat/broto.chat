import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { TextBlock } from './TextBlock'

const html = (t: string) => renderToStaticMarkup(<TextBlock texto={t} />)

describe('tables in messages', () => {
  test('header, rows, alignment and formatting inside cells', () => {
    const h = html(
      [
        'Team repositories:',
        '',
        '| Repo | Branches | Protection |',
        '|:---|---:|:---:|',
        '| **masp-sitef** | 5 | no |',
        '| `masp-tickets-api` | 12 | no |',
        '',
        'Fim.',
      ].join('\n'),
    )
    expect(h).toContain('<div class="tabela-md"><table><thead><tr><th style="text-align:left">Repo</th>')
    expect(h).toContain(
      '<th style="text-align:right">Branches</th><th style="text-align:center">Protection</th>',
    )
    expect(h).toContain('<td style="text-align:left"><strong>masp-sitef</strong></td>')
    expect(h).toContain('<code>masp-tickets-api</code>')
    expect(h).toContain('<p>Team repositories:</p>')
    expect(h).toContain('<p>Fim.</p>')
  })

  test('a row with fewer cells gets empty ones; an escaped pipe stays inside the cell', () => {
    const h = html('| a | b |\n|---|---|\n| just one |\n| x \\| y | z |')
    expect(h).toContain('<td>just one</td><td></td>')
    expect(h).toContain('<td>x | y</td>')
  })

  test('without the dash row, it is not a table', () => {
    expect(html('| a | b |\n| c | d |')).not.toContain('<table>')
  })
})

describe('links with text', () => {
  test('[text](address) becomes a link with the text; a bare address stays a link', () => {
    const h = html(
      'See [the PR #512](https://github.com/broto-chat/broto.chat/pull/512) and https://broto.chat',
    )
    expect(h).toContain(
      '<a href="https://github.com/broto-chat/broto.chat/pull/512" target="_blank" rel="noreferrer"',
    )
    expect(h).toContain('>the PR #512</a>')
    expect(h).toContain('>broto.chat</a>')
    expect(h).not.toContain('](')
  })

  test('only http and https: javascript: stays text', () => {
    const h = html('[click](javascript:alert(1))')
    expect(h).not.toContain('href="javascript')
  })
})

describe('mentions', () => {
  test('a compound name is marked whole', () => {
    const h = renderToStaticMarkup(<TextBlock texto="@Teste Nina, look" agentes={['Teste', 'Teste Nina']} />)
    expect(h).toContain('<span class="mencao">@Teste Nina</span>')
  })
})
