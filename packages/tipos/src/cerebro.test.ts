import { describe, expect, test } from 'bun:test'
import {
  aplicaModelo,
  confereSensivel,
  cortaNoOrcamento,
  deMarkdown,
  linksDe,
  paraMarkdown,
  REGRAS_CEREBRO_PADRAO,
  regrasSempre,
  saudeDo,
  secoesDe,
} from './cerebro'
import type { PaginaWiki } from './memoria'

const nota = (d: Partial<PaginaWiki>): PaginaWiki => ({
  id: d.slug ?? 'x',
  workspaceId: 'w',
  slug: 'x',
  titulo: 'X',
  corpo: '',
  tipo: 'processo',
  resumo: 'r',
  tags: [],
  setorId: null,
  estado: 'active',
  revisadaEm: Date.now(),
  proposta: null,
  autorTipo: 'pessoa',
  autorId: null,
  editorTipo: 'pessoa',
  editorId: null,
  fixada: false,
  sempre: false,
  criadoEm: 0,
  atualizadoEm: 0,
  ...d,
})

describe('brain', () => {
  test('always rules: team before department, oldest first, and the cap cuts the rest', () => {
    const notas = [
      nota({ slug: 'vendas', sempre: true, setorId: 's1', corpo: 'v', criadoEm: 1 }),
      nota({ slug: 'commit', sempre: true, corpo: 'c'.repeat(40), criadoEm: 3 }),
      nota({ slug: 'fuso', sempre: true, corpo: 'f', criadoEm: 2 }),
      nota({ slug: 'outro-setor', sempre: true, setorId: 's2', corpo: 'o' }),
      nota({ slug: 'archived', sempre: true, estado: 'archived' }),
      nota({ slug: 'comum', corpo: 'x' }),
    ]
    const slugs = (ns: PaginaWiki[]) => ns.map((n) => n.slug)
    expect(slugs(regrasSempre(notas, 's1').entram)).toEqual(['fuso', 'commit', 'vendas'])
    expect(slugs(regrasSempre(notas, null).entram)).toEqual(['fuso', 'commit'])
    expect(slugs(regrasSempre(notas).entram)).toContain('outro-setor')
    const curto = regrasSempre(notas, 's1', 10)
    expect(slugs(curto.entram)).toEqual(['fuso'])
    expect(slugs(curto.cortadas)).toEqual(['commit', 'vendas'])
  })

  test('an always rule round-trips through markdown', () => {
    const r = REGRAS_CEREBRO_PADRAO
    const md = paraMarkdown(nota({ slug: 'commit', titulo: 'Commit', sempre: true }), r)
    expect(md.conteudo).toContain('always: true')
    expect(deMarkdown(md.caminho, md.conteudo, r).sempre).toBe(true)
    expect(deMarkdown('a.md', '# A\n\ntexto', r).sempre).toBe(false)
  })

  test('what never gets in: secrets, documents, card and team words', () => {
    expect(confereSensivel('token ghp_abcdefghijklmnopqrstuvwxyz1234')).toContain('looks like a GitHub token')
    expect(confereSensivel('CPF 123.456.789-09')).toContain('contains a CPF')
    expect(confereSensivel('cartão 4111 1111 1111 1111')).toContain('looks like a card number')
    expect(confereSensivel('pedido 1234 5678 9012 3456')).toEqual([])
    expect(confereSensivel('O salário do João', ['salário'])[0]).toContain('salário')
    expect(confereSensivel('Deploy às sextas, depois dos testes.')).toEqual([])
  })

  test('sections, links and budget', () => {
    const corpo =
      'Intro\n\n## Step by step\n\n1. a\n\n## Cautions\n\nVer [[Request Approval|here]] e [[deploy]].'
    expect(secoesDe(corpo).map((s) => s.titulo)).toEqual(['Opening', 'Step by step', 'Cautions'])
    expect(linksDe(corpo)).toEqual(['request-approval', 'deploy'])
    const longo = `${'a'.repeat(50)}\n\n${'b'.repeat(50)}`
    expect(cortaNoOrcamento(longo, 70)).toEqual({ texto: 'a'.repeat(50), cortou: true })
  })

  test('health: broken link, no summary, expired and orphan', () => {
    const r = aplicaModelo(REGRAS_CEREBRO_PADRAO, 'desenvolvimento')
    const velha = Date.now() - 400 * 86_400_000
    const s = saudeDo(
      [
        nota({ slug: 'a', corpo: '## Step by step\n\nver [[b]] e [[sumiu]]' }),
        nota({ slug: 'b', resumo: '', corpo: 'oi' }),
        nota({ slug: 'c', revisadaEm: velha, corpo: '## Quando usar\n\nsempre' }),
      ],
      r,
    )
    expect(s.quebrados.map((q) => q.alvo)).toEqual(['sumiu'])
    expect(s.semResumo).toEqual(['b'])
    expect(s.vencidas).toEqual(['c'])
    expect(s.orfas).toEqual(['c'])
    expect(r.tipos.some((t) => t.id === 'adr')).toBe(true)
  })

  test('markdown with frontmatter round-trips (Obsidian)', () => {
    const n = nota({
      slug: 'deploy',
      titulo: 'Deploy: como subir',
      tags: ['infra'],
      corpo: '## Step by step\n\n1. x',
    })
    const md = paraMarkdown(n, REGRAS_CEREBRO_PADRAO)
    expect(md.caminho).toBe('processo/deploy.md')
    const volta = deMarkdown(md.caminho, md.conteudo, REGRAS_CEREBRO_PADRAO)
    expect(volta).toMatchObject({
      slug: 'deploy',
      titulo: 'Deploy: como subir',
      tipo: 'processo',
      tags: ['infra'],
    })
    expect(volta.corpo).toBe('## Step by step\n\n1. x')
    // nota do Obsidian sem frontmatter: tipo pela pasta
    expect(deMarkdown('Regra/Desconto.md', '# Desconto\n\ntexto', REGRAS_CEREBRO_PADRAO).tipo).toBe('regra')
  })
})
