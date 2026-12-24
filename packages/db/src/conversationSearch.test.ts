import { expect, setDefaultTimeout, test } from 'bun:test'
import { Db } from './index'

setDefaultTimeout(30_000)

const prepare = (texts: string[]) => {
  const b = new Db()
  const p = b.createPerson('ana@ex.com', 'Ana', 'hash')
  const w = b.createWorkspace('Estúdio', p.id)
  const c = b.createConversation(w.id, 'channel', 'geral', [{ tipo: 'person', id: p.id }])
  const other = b.createConversation(w.id, 'channel', 'outra', [{ tipo: 'person', id: p.id }])
  for (const text of texts)
    b.createMessage({ conversaId: c.id, autorTipo: 'person', autorId: p.id, texto: text })
  b.createMessage({
    conversaId: other.id,
    autorTipo: 'person',
    autorId: p.id,
    texto: 'prazo do estúdio é sexta',
  })
  return { b, c }
}

test('the conversation search uses the index: accents, word starts and only this conversation', () => {
  const { b, c } = prepare(['O prazo do Estúdio Norte é sexta', 'deploys de ontem', 'nada a ver'])
  expect(b.conversationSearch(c.id, 'prazo estudio').map((m) => m.texto)).toEqual([
    'O prazo do Estúdio Norte é sexta',
  ])
  expect(b.conversationSearch(c.id, 'deploy').map((m) => m.texto)).toEqual(['deploys de ontem'])
})

test('with no message holding every word, the best partial matches come back', () => {
  const { b, c } = prepare([
    'o contrato da Lia passou',
    'o contrato e o deploy da Lia passaram',
    'deploy amanhã',
  ])
  const found = b.conversationSearch(c.id, 'contrato deploy cancelado').map((m) => m.texto)
  expect(found[0]).toBe('o contrato e o deploy da Lia passaram')
  expect(found).toHaveLength(3)
  expect(b.conversationSearch(c.id, '"; DROP')).toEqual([])
})
