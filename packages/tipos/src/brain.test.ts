import { describe, expect, test } from 'bun:test'
import {
  alwaysRules,
  applyModel,
  checkSensitive,
  cutInBudget,
  DEFAULT_BRAIN_RULES,
  forMarkdown,
  healthOf,
  linksOf,
  ofMarkdown,
  sectionsOf,
} from './brain'
import type { WikiPage } from './memory'

const note = (d: Partial<WikiPage>): WikiPage => ({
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
  autorTipo: 'person',
  autorId: null,
  editorTipo: 'person',
  editorId: null,
  fixada: false,
  sempre: false,
  criadoEm: 0,
  atualizadoEm: 0,
  ...d,
})

describe('brain', () => {
  test('always rules: team before department, oldest first, and the cap cuts the rest', () => {
    const notes = [
      note({ slug: 'vendas', sempre: true, setorId: 's1', corpo: 'v', criadoEm: 1 }),
      note({ slug: 'commit', sempre: true, corpo: 'c'.repeat(40), criadoEm: 3 }),
      note({ slug: 'fuso', sempre: true, corpo: 'f', criadoEm: 2 }),
      note({ slug: 'outro-setor', sempre: true, setorId: 's2', corpo: 'o' }),
      note({ slug: 'archived', sempre: true, estado: 'archived' }),
      note({ slug: 'comum', corpo: 'x' }),
    ]
    const slugs = (ns: WikiPage[]) => ns.map((n) => n.slug)
    expect(slugs(alwaysRules(notes, 's1').entram)).toEqual(['fuso', 'commit', 'vendas'])
    expect(slugs(alwaysRules(notes, null).entram)).toEqual(['fuso', 'commit'])
    expect(slugs(alwaysRules(notes).entram)).toContain('outro-setor')
    const short = alwaysRules(notes, 's1', 10)
    expect(slugs(short.entram)).toEqual(['fuso'])
    expect(slugs(short.cortadas)).toEqual(['commit', 'vendas'])
  })

  test('an always rule round-trips through markdown', () => {
    const r = DEFAULT_BRAIN_RULES
    const md = forMarkdown(note({ slug: 'commit', titulo: 'Commit', sempre: true }), r)
    expect(md.conteudo).toContain('always: true')
    expect(ofMarkdown(md.caminho, md.conteudo, r).sempre).toBe(true)
    expect(ofMarkdown('a.md', '# A\n\ntexto', r).sempre).toBe(false)
  })

  test('what never gets in: secrets, documents, card and team words', () => {
    expect(checkSensitive('token ghp_abcdefghijklmnopqrstuvwxyz1234')).toContain('looks like a GitHub token')
    expect(checkSensitive('CPF 123.456.789-09')).toContain('contains a CPF')
    expect(checkSensitive('cartão 4111 1111 1111 1111')).toContain('looks like a card number')
    expect(checkSensitive('pedido 1234 5678 9012 3456')).toEqual([])
    expect(checkSensitive('O salário do João', ['salário'])[0]).toContain('salário')
    expect(checkSensitive('Deploy às sextas, depois dos testes.')).toEqual([])
  })

  test('sections, links and budget', () => {
    const body =
      'Intro\n\n## Step by step\n\n1. a\n\n## Cautions\n\nVer [[Request Approval|here]] e [[deploy]].'
    expect(sectionsOf(body).map((s) => s.titulo)).toEqual(['Opening', 'Step by step', 'Cautions'])
    expect(linksOf(body)).toEqual(['request-approval', 'deploy'])
    const long = `${'a'.repeat(50)}\n\n${'b'.repeat(50)}`
    expect(cutInBudget(long, 70)).toEqual({ texto: 'a'.repeat(50), cortou: true })
  })

  test('health: broken link, no summary, expired and orphan', () => {
    const r = applyModel(DEFAULT_BRAIN_RULES, 'desenvolvimento')
    const old = Date.now() - 400 * 86_400_000
    const s = healthOf(
      [
        note({ slug: 'a', corpo: '## Step by step\n\nver [[b]] e [[sumiu]]' }),
        note({ slug: 'b', resumo: '', corpo: 'oi' }),
        note({ slug: 'c', revisadaEm: old, corpo: '## Quando usar\n\nsempre' }),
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
    const n = note({
      slug: 'deploy',
      titulo: 'Deploy: como subir',
      tags: ['infra'],
      corpo: '## Step by step\n\n1. x',
    })
    const md = forMarkdown(n, DEFAULT_BRAIN_RULES)
    expect(md.caminho).toBe('processo/deploy.md')
    const rollback = ofMarkdown(md.caminho, md.conteudo, DEFAULT_BRAIN_RULES)
    expect(rollback).toMatchObject({
      slug: 'deploy',
      titulo: 'Deploy: como subir',
      tipo: 'processo',
      tags: ['infra'],
    })
    expect(rollback.corpo).toBe('## Step by step\n\n1. x')
    // nota do Obsidian sem frontmatter: tipo pela pasta
    expect(ofMarkdown('Regra/Desconto.md', '# Desconto\n\ntexto', DEFAULT_BRAIN_RULES).tipo).toBe('regra')
  })
})
