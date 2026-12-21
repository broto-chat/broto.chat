import { describe, expect, test } from 'bun:test'
import type { Passo } from '@broto/tipos'
import { renderToString } from 'react-dom/server'
import { PassoBusca } from './DetalheExecucao'
import { etiquetasEmOrdem, ferramentasDoRodape, textoDaBusca } from './tracoBusca'

const f = (nome: string, app: string) => ({ nome, app })
const passo = (p: Partial<Passo>): Passo => ({ texto: 'x', estado: 'feito', em: 0, ...p })

describe('textoDaBusca', () => {
  test('um app só', () => {
    const t = textoDaBusca({ consulta: 'abrir issue', liberadas: [f('a', 'GitHub'), f('b', 'GitHub')] })
    expect(`${t.texto} · ${t.resultado}`).toBe('Searched for tools: abrir issue · unlocked 2 from GitHub')
  })
  test('apps diferentes', () => {
    expect(textoDaBusca({ consulta: 'x', liberadas: [f('a', 'Drive'), f('b', 'Planilhas')] }).resultado).toBe(
      'unlocked 2 across 2 apps',
    )
  })
  test('none found', () => {
    const t = textoDaBusca({ consulta: 'mandar fax', liberadas: [] })
    expect(t.vazio).toBe(true)
    expect(t.resultado).toBe('none found')
  })
})

test('etiquetas: app que mais aparece primeiro', () => {
  const o = etiquetasEmOrdem([f('d1', 'Drive'), f('p1', 'Planilhas'), f('p2', 'Planilhas')])
  expect(o.map((x) => x.nome)).toEqual(['p1', 'p2', 'd1'])
})

describe('ferramentasDoRodape', () => {
  test('execução antiga, sem kit: nada', () => {
    expect(ferramentasDoRodape([passo({})])).toBeNull()
  })
  test('soma as liberadas às carregadas e tira das sob demanda', () => {
    const passos = [
      passo({ kit: { carregadas: 50, sobDemanda: 62 } }),
      passo({ busca: { consulta: 'a', liberadas: [f('x', 'G'), f('y', 'G')] } }),
      passo({ busca: { consulta: 'b', liberadas: [f('x', 'G')] } }),
    ]
    expect(ferramentasDoRodape(passos)).toBe('52 tools loaded, 60 on demand')
  })
  test('nada sob demanda: só o total', () => {
    const passos = [
      passo({ kit: { carregadas: 2, sobDemanda: 1 } }),
      passo({ busca: { consulta: 'a', liberadas: [f('x', 'G')] } }),
    ]
    expect(ferramentasDoRodape(passos)).toBe('3 tools')
  })
})

describe('PassoBusca', () => {
  test('até 6 etiquetas e o +N com rótulo para leitor de tela', () => {
    const liberadas = Array.from({ length: 11 }, (_, i) => f(`t${i}`, i < 6 ? 'Drive' : 'Planilhas'))
    const busca = { consulta: 'planilha', liberadas }
    const h = renderToString(<PassoBusca passo={passo({ busca })} busca={busca} />)
    expect(h.match(/class="traco-etiqueta"/g)?.length).toBe(6)
    expect(h).toContain('aria-label="Show 5 more tools"')
    expect(h).toContain('+<!-- -->5')
    expect(h).toContain('aria-label="Unlocked tools"')
    expect(h).toContain('<span>Drive</span>')
  })
  test('um app só: etiqueta sem o nome do app', () => {
    const busca = { consulta: 'issue', liberadas: [f('criar_issue', 'GitHub'), f('listar_issues', 'GitHub')] }
    const h = renderToString(<PassoBusca passo={passo({ busca })} busca={busca} />)
    expect(h).toContain('unlocked 2 from GitHub')
    expect(h).not.toContain('<span>GitHub</span>')
  })
  test('nenhuma achada não tem etiquetas', () => {
    const busca = { consulta: 'fax', liberadas: [] }
    const h = renderToString(<PassoBusca passo={passo({ busca })} busca={busca} />)
    expect(h).toContain('none found')
    expect(h).not.toContain('traco-etiqueta')
  })
})
