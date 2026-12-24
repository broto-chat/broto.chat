/** ADR 0065: o agente diz numa linha o que vai fazer antes de um trabalho demorado. Sem rede. */
import { describe, expect, test } from 'bun:test'
import { TOOLS } from './tools'
import { nowLine } from './tools/conversations'

describe('nowLine', () => {
  test('one line, with no @ that wakes anyone, up to 200 characters', () => {
    expect(nowLine('  Vou abrir o painel\n  e conferir com @Rui  ')).toBe(
      'Vou abrir o painel e conferir com Rui',
    )
    const long = nowLine('a'.repeat(300))
    expect(long?.length).toBe(200)
    expect(long?.endsWith('…')).toBe(true)
    expect(nowLine('   ')).toBeNull()
  })
  test('a line that looks like a key is refused', () => {
    expect(nowLine('vou usar a senha: hunter2-abc')).toBeNull()
    expect(nowLine('com o token ghp_abcdefghijklmnopqrstuvwxyz')).toBeNull()
  })
})

const tool = TOOLS.find((f) => f.nome === 'avisar_agora')

function context(getRun: Record<string, unknown>) {
  const created: unknown[] = []
  const notices: unknown[] = []
  const ctx = {
    execucao: {
      conversaId: 'c1',
      threadId: null,
      pessoaId: 'p1',
      rotinaId: null,
      delegacaoId: null,
      ...getRun,
    },
    agente: { id: 'a1' },
    db: {
      createMessage: (d: Record<string, unknown>) => {
        const m = { id: `m${created.length}`, ...d }
        created.push(m)
        return m
      },
    },
    avisa: (a: unknown) => notices.push(a),
  }
  return { ctx, criadas: created, avisos: notices }
}

describe('avisar_agora', () => {
  test('posts the line in the conversation, once per run', async () => {
    if (!tool) throw new Error('sem a ferramenta')
    const { ctx, criadas, avisos } = context({ id: 'e1', threadId: 't9' })
    // biome-ignore lint/suspicious/noExplicitAny: contexto mínimo, só o que a ferramenta usa
    const r = await tool.executa(ctx as any, { texto: 'Vou abrir o navegador e já te mando.' })
    expect(r).toContain('has seen the line')
    expect(criadas).toEqual([
      {
        id: 'm0',
        conversaId: 'c1',
        threadId: 't9',
        autorTipo: 'agent',
        autorId: 'a1',
        texto: 'Vou abrir o navegador e já te mando.',
        execucaoId: 'e1',
      },
    ])
    expect(avisos).toHaveLength(1)
    // biome-ignore lint/suspicious/noExplicitAny: idem
    const other = await tool.executa(ctx as any, { texto: 'De novo' })
    expect(other).toContain('already said')
    expect(criadas).toHaveLength(1)
  })

  test("routine, another agent's request or a run without a conversation does not post", async () => {
    if (!tool) throw new Error('sem a ferramenta')
    for (const extra of [{ rotinaId: 'r' }, { delegacaoId: 'd' }, { conversaId: null }, { pessoaId: null }]) {
      const { ctx, criadas } = context({ id: `e-${Object.keys(extra)[0]}`, ...extra })
      // biome-ignore lint/suspicious/noExplicitAny: idem
      expect(await tool.executa(ctx as any, { texto: 'Vou fazer' })).toContain('Nobody is waiting')
      expect(criadas).toHaveLength(0)
    }
  })

  test('a line with a key is refused without posting', async () => {
    if (!tool) throw new Error('sem a ferramenta')
    const { ctx, criadas } = context({ id: 'e-chave' })
    // biome-ignore lint/suspicious/noExplicitAny: idem
    await expect(tool.executa(ctx as any, { texto: 'password=abc123' })).rejects.toThrow(
      'no keys or passwords',
    )
    expect(criadas).toHaveLength(0)
  })
})
