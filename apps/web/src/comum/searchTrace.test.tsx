import { describe, expect, test } from 'bun:test'
import type { Step } from '@broto/types'
import { renderToString } from 'react-dom/server'
import { SearchStep } from './RunDetail'
import { footerTools, orderLabels, searchText } from './searchTrace'

const f = (nome: string, app: string) => ({ nome, app })
const step = (p: Partial<Step>): Step => ({ texto: 'x', estado: 'feito', em: 0, ...p })

describe('textoDaBusca', () => {
  test('a single app', () => {
    const t = searchText({ consulta: 'open issue', liberadas: [f('a', 'GitHub'), f('b', 'GitHub')] })
    expect(`${t.texto} · ${t.resultado}`).toBe('Searched for tools: open issue · unlocked 2 from GitHub')
  })
  test('different apps', () => {
    expect(searchText({ consulta: 'x', liberadas: [f('a', 'Drive'), f('b', 'Sheets')] }).resultado).toBe(
      'unlocked 2 across 2 apps',
    )
  })
  test('none found', () => {
    const t = searchText({ consulta: 'send fax', liberadas: [] })
    expect(t.vazio).toBe(true)
    expect(t.resultado).toBe('none found')
  })
})

test('tags: the most frequent app first', () => {
  const o = orderLabels([f('d1', 'Drive'), f('p1', 'Sheets'), f('p2', 'Sheets')])
  expect(o.map((x) => x.nome)).toEqual(['p1', 'p2', 'd1'])
})

describe('ferramentasDoRodape', () => {
  test('old run, no kit: nothing', () => {
    expect(footerTools([step({})])).toBeNull()
  })
  test('adds the unlocked to the loaded and subtracts from on demand', () => {
    const steps = [
      step({ kit: { carregadas: 50, sobDemanda: 62 } }),
      step({ busca: { consulta: 'a', liberadas: [f('x', 'G'), f('y', 'G')] } }),
      step({ busca: { consulta: 'b', liberadas: [f('x', 'G')] } }),
    ]
    expect(footerTools(steps)).toBe('52 tools loaded, 60 on demand')
  })
  test('nothing on demand: only the total', () => {
    const steps = [
      step({ kit: { carregadas: 2, sobDemanda: 1 } }),
      step({ busca: { consulta: 'a', liberadas: [f('x', 'G')] } }),
    ]
    expect(footerTools(steps)).toBe('3 tools')
  })
})

describe('PassoBusca', () => {
  test('up to 6 tags and the +N with a label for screen readers', () => {
    const released = Array.from({ length: 11 }, (_, i) => f(`t${i}`, i < 6 ? 'Drive' : 'Sheets'))
    const search = { consulta: 'spreadsheet', liberadas: released }
    const h = renderToString(<SearchStep passo={step({ busca: search })} busca={search} />)
    expect(h.match(/class="traco-etiqueta"/g)?.length).toBe(6)
    expect(h).toContain('aria-label="Show 5 more tools"')
    expect(h).toContain('+<!-- -->5')
    expect(h).toContain('aria-label="Unlocked tools"')
    expect(h).toContain('<span>Drive</span>')
  })
  test('a single app: tag without the app name', () => {
    const search = {
      consulta: 'issue',
      liberadas: [f('criar_issue', 'GitHub'), f('listar_issues', 'GitHub')],
    }
    const h = renderToString(<SearchStep passo={step({ busca: search })} busca={search} />)
    expect(h).toContain('unlocked 2 from GitHub')
    expect(h).not.toContain('<span>GitHub</span>')
  })
  test('none found has no tags', () => {
    const search = { consulta: 'fax', liberadas: [] }
    const h = renderToString(<SearchStep passo={step({ busca: search })} busca={search} />)
    expect(h).toContain('none found')
    expect(h).not.toContain('traco-etiqueta')
  })
})
