import { describe, expect, test } from 'bun:test'
import { z } from 'zod'
import { idiomaDoPedido, textoDoErro, tr } from './idioma'
import { ErroDeCorpo, ErroPedido } from './pedido'

const pedido = (aceita?: string, idioma?: string) => ({
  req: { header: (nome: string) => (nome.toLowerCase() === 'accept-language' ? aceita : undefined) },
  get: (chave: string) => (chave === 'pessoa' && idioma ? { idioma } : undefined),
})

describe('idioma do pedido', () => {
  test('a pessoa autenticada vale mais que o cabeçalho', () => {
    expect(idiomaDoPedido(pedido('en-US,en;q=0.9', 'pt-BR') as never)).toBe('pt-BR')
    expect(idiomaDoPedido(pedido('pt-BR', 'en') as never)).toBe('en')
  })

  test('sem pessoa, usa o Accept-Language', () => {
    expect(idiomaDoPedido(pedido('pt-BR,pt;q=0.9,en;q=0.8') as never)).toBe('pt-BR')
    expect(idiomaDoPedido(pedido('fr-FR,pt;q=0.8') as never)).toBe('pt-BR')
    expect(idiomaDoPedido(pedido('en-GB') as never)).toBe('en')
  })

  test('sem nada, o inglês é o padrão', () => {
    expect(idiomaDoPedido(pedido() as never)).toBe('en')
    expect(idiomaDoPedido(pedido('fr-FR,de') as never)).toBe('en')
    expect(idiomaDoPedido(pedido(undefined, 'es') as never)).toBe('en')
  })
})

describe('tradução do texto', () => {
  test('inglês é a fonte e pt-BR vem do catálogo', () => {
    expect(tr(pedido('en') as never, 'Not found.')).toBe('Not found.')
    expect(tr(pedido('pt-BR') as never, 'Not found.')).toBe('Não encontrado.')
  })

  test('preenche os campos nos dois idiomas', () => {
    expect(tr(pedido('en') as never, 'An agent named {name} already exists.', { name: 'Lia' })).toBe(
      'An agent named Lia already exists.',
    )
    expect(tr(pedido('pt-BR') as never, 'An agent named {name} already exists.', { name: 'Lia' })).toBe(
      'Já existe um agente chamado Lia.',
    )
  })

  test('texto fora do catálogo passa como veio', () => {
    expect(tr(pedido('pt-BR') as never, 'Something new.')).toBe('Something new.')
  })

  test('traduz também os campos que são textos do catálogo', () => {
    expect(
      tr(pedido('pt-BR') as never, 'You cannot {action} in #{channel}.', {
        action: 'send messages',
        channel: 'geral',
      }),
    ).toBe('Você não pode mandar mensagens em #geral.')
  })

  test('erro do pedido leva a chave e os campos, e a mensagem sai em inglês', () => {
    const erro = new ErroPedido(409, 'A #{channel} already exists.', { channel: 'geral' })
    expect(erro.message).toBe('A #geral already exists.')
    expect(textoDoErro(pedido('pt-BR') as never, erro)).toBe('Já existe um #geral.')
  })

  test('a validação do corpo traduz cada mensagem', () => {
    const r = z.object({ nome: z.string().min(1, 'Give the channel a name.') }).safeParse({ nome: '' })
    if (r.success) throw new Error('devia falhar')
    const erro = new ErroDeCorpo(r.error)
    expect(textoDoErro(pedido('pt-BR') as never, erro)).toContain('Dê um nome ao canal.')
    expect(textoDoErro(pedido('en') as never, erro)).toContain('Give the channel a name.')
  })
})
