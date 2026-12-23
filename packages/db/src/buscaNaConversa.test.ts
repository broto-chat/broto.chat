import { expect, test } from 'bun:test'
import { Banco } from './index'

const prepara = (textos: string[]) => {
  const b = new Banco()
  const p = b.criaPessoa('ana@ex.com', 'Ana', 'hash')
  const w = b.criaWorkspace('Estúdio', p.id)
  const c = b.criaConversa(w.id, 'channel', 'geral', [{ tipo: 'person', id: p.id }])
  const outra = b.criaConversa(w.id, 'channel', 'outra', [{ tipo: 'person', id: p.id }])
  for (const texto of textos) b.criaMensagem({ conversaId: c.id, autorTipo: 'person', autorId: p.id, texto })
  b.criaMensagem({
    conversaId: outra.id,
    autorTipo: 'person',
    autorId: p.id,
    texto: 'prazo do estúdio é sexta',
  })
  return { b, c }
}

test('the conversation search uses the index: accents, word starts and only this conversation', () => {
  const { b, c } = prepara(['O prazo do Estúdio Norte é sexta', 'deploys de ontem', 'nada a ver'])
  expect(b.buscaNaConversa(c.id, 'prazo estudio').map((m) => m.texto)).toEqual([
    'O prazo do Estúdio Norte é sexta',
  ])
  expect(b.buscaNaConversa(c.id, 'deploy').map((m) => m.texto)).toEqual(['deploys de ontem'])
})

test('with no message holding every word, the best partial matches come back', () => {
  const { b, c } = prepara([
    'o contrato da Lia passou',
    'o contrato e o deploy da Lia passaram',
    'deploy amanhã',
  ])
  const achadas = b.buscaNaConversa(c.id, 'contrato deploy cancelado').map((m) => m.texto)
  expect(achadas[0]).toBe('o contrato e o deploy da Lia passaram')
  expect(achadas).toHaveLength(3)
  expect(b.buscaNaConversa(c.id, '"; DROP')).toEqual([])
})
