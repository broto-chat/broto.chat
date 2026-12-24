import { describe, expect, test } from 'bun:test'
import { z } from 'zod'
import { errorText, requestLanguage, tr } from './language'
import { BodyError, RequestError } from './request'

const request = (accept?: string, language?: string) => ({
  req: { header: (name: string) => (name.toLowerCase() === 'accept-language' ? accept : undefined) },
  get: (key: string) => (key === 'pessoa' && language ? { idioma: language } : undefined),
})

describe('language of the request', () => {
  test('the authenticated person counts more than the header', () => {
    expect(requestLanguage(request('en-US,en;q=0.9', 'pt-BR') as never)).toBe('pt-BR')
    expect(requestLanguage(request('pt-BR', 'en') as never)).toBe('en')
  })

  test('without a person, uses Accept-Language', () => {
    expect(requestLanguage(request('pt-BR,pt;q=0.9,en;q=0.8') as never)).toBe('pt-BR')
    expect(requestLanguage(request('fr-FR,pt;q=0.8') as never)).toBe('pt-BR')
    expect(requestLanguage(request('en-GB') as never)).toBe('en')
  })

  test('with nothing, English is the default', () => {
    expect(requestLanguage(request() as never)).toBe('en')
    expect(requestLanguage(request('fr-FR,de') as never)).toBe('en')
    expect(requestLanguage(request(undefined, 'es') as never)).toBe('en')
  })
})

describe('text translation', () => {
  test('English is the source and pt-BR comes from the catalog', () => {
    expect(tr(request('en') as never, 'Not found.')).toBe('Not found.')
    expect(tr(request('pt-BR') as never, 'Not found.')).toBe('Não encontrado.')
  })

  test('fills the fields in both languages', () => {
    expect(tr(request('en') as never, 'An agent named {name} already exists.', { name: 'Lia' })).toBe(
      'An agent named Lia already exists.',
    )
    expect(tr(request('pt-BR') as never, 'An agent named {name} already exists.', { name: 'Lia' })).toBe(
      'Já existe um agente chamado Lia.',
    )
  })

  test('text outside the catalog passes as it came', () => {
    expect(tr(request('pt-BR') as never, 'Something new.')).toBe('Something new.')
  })

  test('also translates the fields that are catalog texts', () => {
    expect(
      tr(request('pt-BR') as never, 'You cannot {action} in #{channel}.', {
        action: 'send messages',
        channel: 'geral',
      }),
    ).toBe('Você não pode mandar mensagens em #geral.')
  })

  test('request error carries the key and the fields, and the message comes out in English', () => {
    const error = new RequestError(409, 'A #{channel} already exists.', { channel: 'geral' })
    expect(error.message).toBe('A #geral already exists.')
    expect(errorText(request('pt-BR') as never, error)).toBe('Já existe um #geral.')
  })

  test('body validation translates each message', () => {
    const r = z.object({ nome: z.string().min(1, 'Give the channel a name.') }).safeParse({ nome: '' })
    if (r.success) throw new Error('devia falhar')
    const error = new BodyError(r.error)
    expect(errorText(request('pt-BR') as never, error)).toContain('Dê um nome ao canal.')
    expect(errorText(request('en') as never, error)).toContain('Give the channel a name.')
  })
})
