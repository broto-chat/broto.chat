import { z } from 'zod'
import { eventsInLanguage } from '../auditLanguage'
import type { RouteContext } from '../http/context'
import { requestLanguage } from '../http/language'
import { body, ofWs, RequestError } from '../http/request'

export function vaultRoutes({ w, db, cifra, avisa, exige, registraMudancaDaTela }: RouteContext) {
  const vaultSchema = z.object({
    tipo: z.enum(['login', 'chave']),
    nome: z.string().trim().min(1).max(80),
    site: z.string().trim().max(400).default(''),
    usuario: z.string().trim().max(200).default(''),
    descricao: z.string().trim().max(300).default(''),
    valor: z.string().min(1).max(20_000),
    agentes: z.array(z.string()).nullable().default(null),
    expiraEm: z.number().int().positive().nullable().default(null),
  })

  w.get('/vault', (c) => c.json(db.vault(c.get('workspace').id)))

  w.post('/vault', async (c) => {
    exige(c, 'cofre.gerenciar')
    const ws = c.get('workspace')
    const b = await body(c, vaultSchema)
    if (b.tipo === 'chave' && !/^[A-Z][A-Z0-9_]{0,63}$/.test(b.nome))
      throw new RequestError(400, 'A key name is uppercase, like GITHUB_TOKEN.')
    if (db.vaultItemByName(ws.id, b.nome))
      throw new RequestError(409, '{name} already exists in the vault.', { name: b.nome })
    const { valor, ...resto } = b
    const it = db.createVaultItem(
      { workspaceId: ws.id, ...resto, criadoPor: c.get('pessoa').id },
      await cifra.cifra(valor),
    )
    db.register({
      workspaceId: ws.id,
      tipo: 'cofre.criado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Saved ${it.nome} in the vault`,
      dados: { itemId: it.id },
    })
    avisa(ws.id, { tipo: 'cofre', item: it })
    return c.json(it, 201)
  })

  w.patch('/vault/:id', async (c) => {
    exige(c, 'cofre.gerenciar')
    const ws = c.get('workspace')
    const it = ofWs(db.vaultItem(c.req.param('id')), ws)
    const b = await body(c, vaultSchema.omit({ tipo: true }).partial())
    const sent = (await c.req.json().catch(() => ({}))) as Record<string, unknown>
    const { valor, ...resto } = Object.fromEntries(Object.entries(b).filter(([k]) => k in sent)) as typeof b
    for (const id of resto.agentes ?? []) ofWs(db.agent(id), ws)
    const fresh = db.updateVaultItem(it.id, {
      ...resto,
      ...(valor ? { valorCifrado: await cifra.cifra(valor) } : {}),
    })
    const visible = Object.keys(resto)
    if (visible.length)
      registraMudancaDaTela(c, {
        alvoTipo: 'cofre',
        alvoId: it.id,
        alvoNome: it.nome,
        acao: 'alterar',
        antes: Object.fromEntries(visible.map((k) => [k, it[k as keyof typeof it]])),
        depois: resto as Record<string, unknown>,
      })
    db.register({
      workspaceId: ws.id,
      tipo: 'cofre.alterado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: valor
        ? `Changed the value of ${it.nome}`
        : `Changed ${Object.keys(resto).join(', ')} of ${it.nome}`,
      dados: { itemId: it.id },
    })
    if (fresh) avisa(ws.id, { tipo: 'cofre', item: fresh })
    return c.json(fresh)
  })

  w.get('/vault/:id/history', (c) => {
    const ws = c.get('workspace')
    const it = ofWs(db.vaultItem(c.req.param('id')), ws)
    return c.json(
      eventsInLanguage(
        requestLanguage(c),
        db.events(ws.id, 100, { tipo: 'cofre.', dado: ['itemId', it.id] }),
      ),
    )
  })

  w.delete('/vault/:id', (c) => {
    exige(c, 'cofre.gerenciar')
    const ws = c.get('workspace')
    const it = ofWs(db.vaultItem(c.req.param('id')), ws)
    db.deleteVaultItem(it.id)
    registraMudancaDaTela(c, {
      alvoTipo: 'cofre',
      alvoId: it.id,
      alvoNome: it.nome,
      acao: 'apagar',
      antes: { tipo: it.tipo, nome: it.nome, site: it.site, usuario: it.usuario, descricao: it.descricao },
      depois: { apagado: true },
    })
    db.register({
      workspaceId: ws.id,
      tipo: 'cofre.apagado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Removed ${it.nome} from the vault`,
      dados: { itemId: it.id },
    })
    avisa(ws.id, { tipo: 'cofre', item: it, removido: true })
    return c.json({ ok: true })
  })
}
