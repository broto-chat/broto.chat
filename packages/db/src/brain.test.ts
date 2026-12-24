import { expect, setDefaultTimeout, test } from 'bun:test'
import { Db } from './index'

setDefaultTimeout(30_000)

test('brain: search by relevance, accent-insensitive, with any word when not all match', () => {
  const b = new Db()
  const ws = b.createWorkspace('T', b.createPerson('a@a.com', 'A', 'x').id)
  b.createPage({
    workspaceId: ws.id,
    slug: 'aprovacao-de-pedidos',
    titulo: 'Aprovação de pedidos',
    corpo: '## Regra\n\nTodo pedido acima de R$ 500 passa pelo financeiro.',
    autorTipo: 'person',
    autorId: null,
    resumo: 'Quem aprova pedido caro',
    tipo: 'regra',
  })
  b.createPage({
    workspaceId: ws.id,
    slug: 'ferias',
    titulo: 'Férias',
    corpo: 'Peça com 30 dias.',
    autorTipo: 'person',
    autorId: null,
  })
  const r = b.brainSearch(ws.id, 'aprovacao financeiro')
  expect(r[0]?.nota.slug).toBe('aprovacao-de-pedidos')
  expect(b.brainSearch(ws.id, 'ferias xyz').length).toBe(1)
})
