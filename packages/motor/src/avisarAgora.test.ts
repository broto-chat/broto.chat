/** ADR 0065: o agente diz numa linha o que vai fazer antes de um trabalho demorado. Sem rede. */
import { describe, expect, test } from 'bun:test'
import { FERRAMENTAS } from './ferramentas'
import { linhaDeAgora } from './ferramentas/conversas'

describe('linhaDeAgora', () => {
  test('one line, with no @ that wakes anyone, up to 200 characters', () => {
    expect(linhaDeAgora('  Vou abrir o painel\n  e conferir com @Rui  ')).toBe(
      'Vou abrir o painel e conferir com Rui',
    )
    const longa = linhaDeAgora('a'.repeat(300))
    expect(longa?.length).toBe(200)
    expect(longa?.endsWith('…')).toBe(true)
    expect(linhaDeAgora('   ')).toBeNull()
  })
  test('a line that looks like a key is refused', () => {
    expect(linhaDeAgora('vou usar a senha: hunter2-abc')).toBeNull()
    expect(linhaDeAgora('com o token ghp_abcdefghijklmnopqrstuvwxyz')).toBeNull()
  })
})

const ferramenta = FERRAMENTAS.find((f) => f.nome === 'avisar_agora')

function contexto(execucao: Record<string, unknown>) {
  const criadas: unknown[] = []
  const avisos: unknown[] = []
  const ctx = {
    execucao: {
      conversaId: 'c1',
      threadId: null,
      pessoaId: 'p1',
      rotinaId: null,
      delegacaoId: null,
      ...execucao,
    },
    agente: { id: 'a1' },
    db: {
      criaMensagem: (d: Record<string, unknown>) => {
        const m = { id: `m${criadas.length}`, ...d }
        criadas.push(m)
        return m
      },
    },
    avisa: (a: unknown) => avisos.push(a),
  }
  return { ctx, criadas, avisos }
}

describe('avisar_agora', () => {
  test('posts the line in the conversation, once per run', async () => {
    if (!ferramenta) throw new Error('sem a ferramenta')
    const { ctx, criadas, avisos } = contexto({ id: 'e1', threadId: 't9' })
    // biome-ignore lint/suspicious/noExplicitAny: contexto mínimo, só o que a ferramenta usa
    const r = await ferramenta.executa(ctx as any, { texto: 'Vou abrir o navegador e já te mando.' })
    expect(r).toContain('has seen the line')
    expect(criadas).toEqual([
      {
        id: 'm0',
        conversaId: 'c1',
        threadId: 't9',
        autorTipo: 'agente',
        autorId: 'a1',
        texto: 'Vou abrir o navegador e já te mando.',
        execucaoId: 'e1',
      },
    ])
    expect(avisos).toHaveLength(1)
    // biome-ignore lint/suspicious/noExplicitAny: idem
    const outra = await ferramenta.executa(ctx as any, { texto: 'De novo' })
    expect(outra).toContain('already said')
    expect(criadas).toHaveLength(1)
  })

  test("routine, another agent's request or a run without a conversation does not post", async () => {
    if (!ferramenta) throw new Error('sem a ferramenta')
    for (const extra of [{ rotinaId: 'r' }, { delegacaoId: 'd' }, { conversaId: null }, { pessoaId: null }]) {
      const { ctx, criadas } = contexto({ id: `e-${Object.keys(extra)[0]}`, ...extra })
      // biome-ignore lint/suspicious/noExplicitAny: idem
      expect(await ferramenta.executa(ctx as any, { texto: 'Vou fazer' })).toContain('Nobody is waiting')
      expect(criadas).toHaveLength(0)
    }
  })

  test('a line with a key is refused without posting', async () => {
    if (!ferramenta) throw new Error('sem a ferramenta')
    const { ctx, criadas } = contexto({ id: 'e-chave' })
    // biome-ignore lint/suspicious/noExplicitAny: idem
    await expect(ferramenta.executa(ctx as any, { texto: 'password=abc123' })).rejects.toThrow(
      'no keys or passwords',
    )
    expect(criadas).toHaveLength(0)
  })
})
