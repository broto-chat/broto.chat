import { describe, expect, test } from 'bun:test'
import type { Passo } from '@broto/tipos'
import { renderToString } from 'react-dom/server'
import { PassoBusca } from './DetalheExecucao'
import { etiquetasEmOrdem, ferramentasDoRodape, textoDaBusca } from './tracoBusca'

const f = (nome: string, app: string) => ({ nome, app })
const passo = (p: Partial<Passo>): Passo => ({ texto: 'x', estado: 'feito', em: 0, ...p })

describe('textoDaBusca', () => {
  test('a single app', () => {
    const t = textoDaBusca({ consulta: 'open issue', liberadas: [f('a', 'GitHub'), f('b', 'GitHub')] })
    expect(`${t.texto} · ${t.resultado}`).toBe('Searched for tools: open issue · unlocked 2 from GitHub')
  })
  test('different apps', () => {
    expect(textoDaBusca({ consulta: 'x', liberadas: [f('a', 'Drive'), f('b', 'Sheets')] }).resultado).toBe(
      'unlocked 2 across 2 apps',
    )
  })
  test('none found', () => {
    const t = textoDaBusca({ consulta: 'send fax', liberadas: [] })
    expect(t.vazio).toBe(true)
    expect(t.resultado).toBe('none found')
  })
})

test('tags: the most frequent app first', () => {
  const o = etiquetasEmOrdem([f('d1', 'Drive'), f('p1', 'Sheets'), f('p2', 'Sheets')])
  expect(o.map((x) => x.nome)).toEqual(['p1', 'p2', 'd1'])
})

describe('ferramentasDoRodape', () => {
  test('old run, no kit: nothing', () => {
    expect(ferramentasDoRodape([passo({})])).toBeNull()
  })
  test('adds the unlocked to the loaded and subtracts from on demand', () => {
    const passos = [
      passo({ kit: { carregadas: 50, sobDemanda: 62 } }),
      passo({ busca: { consulta: 'a', liberadas: [f('x', 'G'), f('y', 'G')] } }),
      passo({ busca: { consulta: 'b', liberadas: [f('x', 'G')] } }),
    ]
    expect(ferramentasDoRodape(passos)).toBe('52 tools loaded, 60 on demand')
  })
  test('nothing on demand: only the total', () => {
    const passos = [
      passo({ kit: { carregadas: 2, sobDemanda: 1 } }),
      passo({ busca: { consulta: 'a', liberadas: [f('x', 'G')] } }),
    ]
    expect(ferramentasDoRodape(passos)).toBe('3 tools')
  })
})

describe('PassoBusca', () => {
  test('up to 6 tags and the +N with a label for screen readers', () => {
    const liberadas = Array.from({ length: 11 }, (_, i) => f(`t${i}`, i < 6 ? 'Drive' : 'Sheets'))
    const busca = { consulta: 'spreadsheet', liberadas }
    const h = renderToString(<PassoBusca passo={passo({ busca })} busca={busca} />)
    expect(h.match(/class="traco-etiqueta"/g)?.length).toBe(6)
    expect(h).toContain('aria-label="Show 5 more tools"')
    expect(h).toContain('+<!-- -->5')
    expect(h).toContain('aria-label="Unlocked tools"')
    expect(h).toContain('<span>Drive</span>')
  })
  test('a single app: tag without the app name', () => {
    const busca = { consulta: 'issue', liberadas: [f('criar_issue', 'GitHub'), f('listar_issues', 'GitHub')] }
    const h = renderToString(<PassoBusca passo={passo({ busca })} busca={busca} />)
    expect(h).toContain('unlocked 2 from GitHub')
    expect(h).not.toContain('<span>GitHub</span>')
  })
  test('none found has no tags', () => {
    const busca = { consulta: 'fax', liberadas: [] }
    const h = renderToString(<PassoBusca passo={passo({ busca })} busca={busca} />)
    expect(h).toContain('none found')
    expect(h).not.toContain('traco-etiqueta')
  })
})
