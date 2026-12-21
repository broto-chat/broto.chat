import { z } from 'zod'
import type { Contexto } from '../http/contexto'
import { corpo, doWs, ErroPedido } from '../http/pedido'

export function rotas({ w, db, cifra, avisa, exige, registraMudancaDaTela }: Contexto) {
  const esquemaCofre = z.object({
    tipo: z.enum(['login', 'chave']),
    nome: z.string().trim().min(1).max(80),
    site: z.string().trim().max(400).default(''),
    usuario: z.string().trim().max(200).default(''),
    descricao: z.string().trim().max(300).default(''),
    valor: z.string().min(1).max(20_000),
    agentes: z.array(z.string()).nullable().default(null),
    expiraEm: z.number().int().positive().nullable().default(null),
  })

  w.get('/cofre', (c) => c.json(db.cofre(c.get('workspace').id)))

  w.post('/cofre', async (c) => {
    exige(c, 'cofre.gerenciar')
    const ws = c.get('workspace')
    const b = await corpo(c, esquemaCofre)
    if (b.tipo === 'chave' && !/^[A-Z][A-Z0-9_]{0,63}$/.test(b.nome))
      throw new ErroPedido(400, 'A key name is uppercase, like GITHUB_TOKEN.')
    if (db.itemCofrePorNome(ws.id, b.nome))
      throw new ErroPedido(409, '{name} already exists in the vault.', { name: b.nome })
    const { valor, ...resto } = b
    const it = db.criaItemCofre(
      { workspaceId: ws.id, ...resto, criadoPor: c.get('pessoa').id },
      await cifra.cifra(valor),
    )
    db.registra({
      workspaceId: ws.id,
      tipo: 'cofre.criado',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: `Saved ${it.nome} in the vault`,
      dados: { itemId: it.id },
    })
    avisa(ws.id, { tipo: 'cofre', item: it })
    return c.json(it, 201)
  })

  w.patch('/cofre/:id', async (c) => {
    exige(c, 'cofre.gerenciar')
    const ws = c.get('workspace')
    const it = doWs(db.itemCofre(c.req.param('id')), ws)
    const b = await corpo(c, esquemaCofre.omit({ tipo: true }).partial())
    const enviado = (await c.req.json().catch(() => ({}))) as Record<string, unknown>
    const { valor, ...resto } = Object.fromEntries(
      Object.entries(b).filter(([k]) => k in enviado),
    ) as typeof b
    for (const id of resto.agentes ?? []) doWs(db.agente(id), ws)
    const novo = db.atualizaItemCofre(it.id, {
      ...resto,
      ...(valor ? { valorCifrado: await cifra.cifra(valor) } : {}),
    })
    const visiveis = Object.keys(resto)
    if (visiveis.length)
      registraMudancaDaTela(c, {
        alvoTipo: 'cofre',
        alvoId: it.id,
        alvoNome: it.nome,
        acao: 'alterar',
        antes: Object.fromEntries(visiveis.map((k) => [k, it[k as keyof typeof it]])),
        depois: resto as Record<string, unknown>,
      })
    db.registra({
      workspaceId: ws.id,
      tipo: 'cofre.alterado',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: valor
        ? `Changed the value of ${it.nome}`
        : `Changed ${Object.keys(resto).join(', ')} of ${it.nome}`,
      dados: { itemId: it.id },
    })
    if (novo) avisa(ws.id, { tipo: 'cofre', item: novo })
    return c.json(novo)
  })

  w.get('/cofre/:id/historico', (c) => {
    const ws = c.get('workspace')
    const it = doWs(db.itemCofre(c.req.param('id')), ws)
    return c.json(db.eventos(ws.id, 100, { tipo: 'cofre.', dado: ['itemId', it.id] }))
  })

  w.delete('/cofre/:id', (c) => {
    exige(c, 'cofre.gerenciar')
    const ws = c.get('workspace')
    const it = doWs(db.itemCofre(c.req.param('id')), ws)
    db.apagaItemCofre(it.id)
    registraMudancaDaTela(c, {
      alvoTipo: 'cofre',
      alvoId: it.id,
      alvoNome: it.nome,
      acao: 'apagar',
      antes: { tipo: it.tipo, nome: it.nome, site: it.site, usuario: it.usuario, descricao: it.descricao },
      depois: { apagado: true },
    })
    db.registra({
      workspaceId: ws.id,
      tipo: 'cofre.apagado',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: `Removed ${it.nome} from the vault`,
      dados: { itemId: it.id },
    })
    avisa(ws.id, { tipo: 'cofre', item: it, removido: true })
    return c.json({ ok: true })
  })
}
