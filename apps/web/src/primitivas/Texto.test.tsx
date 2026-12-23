import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Texto } from './Texto'

const html = (t: string) => renderToStaticMarkup(<Texto texto={t} />)

describe('tabelas nas mensagens', () => {
  test('cabeçalho, linhas, alinhamento e formatação dentro das células', () => {
    const h = html(
      [
        'Repositórios do time:',
        '',
        '| Repo | Branches | Proteção |',
        '|:---|---:|:---:|',
        '| **masp-sitef** | 5 | não |',
        '| `masp-tickets-api` | 12 | não |',
        '',
        'Fim.',
      ].join('\n'),
    )
    expect(h).toContain('<div class="tabela-md"><table><thead><tr><th style="text-align:left">Repo</th>')
    expect(h).toContain(
      '<th style="text-align:right">Branches</th><th style="text-align:center">Proteção</th>',
    )
    expect(h).toContain('<td style="text-align:left"><strong>masp-sitef</strong></td>')
    expect(h).toContain('<code>masp-tickets-api</code>')
    expect(h).toContain('<p>Repositórios do time:</p>')
    expect(h).toContain('<p>Fim.</p>')
  })

  test('linha com menos células fica com as vazias; barra escapada fica dentro da célula', () => {
    const h = html('| a | b |\n|---|---|\n| só uma |\n| x \\| y | z |')
    expect(h).toContain('<td>só uma</td><td></td>')
    expect(h).toContain('<td>x | y</td>')
  })

  test('sem a linha de traços, não é tabela', () => {
    expect(html('| a | b |\n| c | d |')).not.toContain('<table>')
  })
})

describe('links com texto', () => {
  test('[texto](endereço) vira link com o texto; endereço solto continua link', () => {
    const h = html('Veja [o PR #512](https://github.com/broto-chat/broto.chat/pull/512) e https://broto.chat')
    expect(h).toContain(
      '<a href="https://github.com/broto-chat/broto.chat/pull/512" target="_blank" rel="noreferrer"',
    )
    expect(h).toContain('>o PR #512</a>')
    expect(h).toContain('>broto.chat</a>')
    expect(h).not.toContain('](')
  })

  test('só http e https: javascript: fica texto', () => {
    const h = html('[clique](javascript:alert(1))')
    expect(h).not.toContain('href="javascript')
  })
})
