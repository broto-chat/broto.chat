import { describe, expect, test } from 'bun:test'
import type { ItemCaixa } from '@broto/tipos'
import { agrupaFalhas, ehSemConta, levaAContas } from './caixaAgrupa'

const falha = (chave: string, texto: string, em: number, titulo = 'Falhou'): ItemCaixa => ({
  chave,
  tipo: 'falha',
  titulo,
  texto,
  em,
  agenteId: null,
  autor: 'Ana',
  alvo: { tela: 'conversa', conversaId: chave },
  pendente: false,
})

describe('inbox: repeated failures', () => {
  test('two "Missing Anthropic key" become one, ×2, with the new text', () => {
    const r = agrupaFalhas([
      falha('a', 'Falta a chave da Anthropic. Cadastre em Configurações › Provedores.', 1),
      falha('b', 'Falta a chave da OpenAI. Cadastre em Configurações › Provedores.', 5),
    ])
    expect(r).toHaveLength(1)
    expect(r[0]?.vezes).toBe(2)
    expect(r[0]?.chaves).toEqual(['a', 'b'])
    expect(r[0]?.em).toBe(5)
    expect(r[0]?.titulo).toBe('No AI account connected.')
    expect(r[0]?.texto).toBe('Connect one so the agents can reply.')
    expect(r[0]?.conta?.rotulo).toBe('Connect account')
  })
  test('other failures group only if identical', () => {
    const r = agrupaFalhas([falha('a', 'x', 1), falha('b', 'x', 2), falha('c', 'y', 3)])
    expect(r.map((i) => i.vezes)).toEqual([2, 1])
    expect(r[0]?.conta).toBeNull()
  })
  test('items that are not failures pass through unchanged', () => {
    const m = { ...falha('m', 'Falta a chave da Anthropic', 1), tipo: 'mencao' as const }
    expect(ehSemConta(m)).toBe(false)
    expect(agrupaFalhas([m, m])).toHaveLength(2)
  })
})

describe('inbox: AI account errors, one item per code and account', () => {
  const deConta = (
    autor: string,
    em: number,
    codigo: NonNullable<ItemCaixa['erroConta']>['codigo'],
    conta = 'Claude Code',
    voltaEm?: number,
  ): ItemCaixa => ({
    ...falha(`${autor}${em}`, 'Task: raw', em, `${autor} did not finish`),
    autor,
    detalhe: `detail ${em}`,
    erroConta: { codigo, conta, ...(voltaEm ? { voltaEm } : {}) },
  })
  test('expired login of three agents: one line, with the names, the button and the newest detail', () => {
    const r = agrupaFalhas([
      deConta('Lia', 4, 'login_expirado'),
      deConta('Davi', 2, 'login_expirado'),
      deConta('Caio', 5, 'login_expirado'),
      deConta('Lia', 1, 'login_expirado'),
    ])
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({
      vezes: 4,
      em: 5,
      detalhe: 'detail 5',
      titulo: 'The Claude Code account login expired.',
      texto: 'Lia, Davi and Caio stopped replying.',
      conta: { rotulo: 'Reconnect account' },
    })
    expect(r.map(levaAContas)).toEqual([true])
  })
  test('different codes or accounts do not mix', () => {
    const r = agrupaFalhas([
      deConta('Lia', 1, 'login_expirado'),
      deConta('Davi', 2, 'login_expirado', 'OpenAI'),
      deConta('Caio', 3, 'credito_esgotado'),
    ])
    expect(r).toHaveLength(3)
  })
  test('limit says when it is back, using the newest error', () => {
    const agora = Date.UTC(2026, 11, 17, 12, 0)
    const r = agrupaFalhas(
      [
        deConta('Lia', 1, 'limite_esgotado', 'OpenAI', agora - 1),
        deConta('Lia', 2, 'limite_esgotado', 'OpenAI', Date.UTC(2026, 11, 17, 17, 30)),
      ],
      { agora, fuso: 'UTC' },
    )
    expect(r[0]?.texto).toMatch(/^Lia stopped replying\. Back around .*30/)
  })
  test('who does not manage the accounts: no button, and learns who to ask', () => {
    const r = agrupaFalhas([deConta('Lia', 1, 'login_expirado')], { podeContas: false })
    expect(r[0]?.conta?.acao).toBeNull()
    expect(r[0]?.texto).toBe("Lia stopped replying. Ask whoever manages the team's AI accounts.")
    expect(r.map(levaAContas)).toEqual([false])
  })
  test('a provider failure does not lead to the accounts screen', () => {
    const r = agrupaFalhas([deConta('Lia', 1, 'falha_do_provedor', 'Anthropic')])
    expect(r[0]?.titulo).toBe('Anthropic did not respond.')
    expect(r.map(levaAContas)).toEqual([false])
  })
})
