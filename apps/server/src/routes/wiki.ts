import { nomeDeSlug, slugLivre } from '@broto/engine'
import { checkSensitive, forMarkdown, healthOf, ofMarkdown, type Workspace } from '@broto/types'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { body, ofWs, RequestError } from '../http/request'
import { listAcceptingOld } from '../http/schemas'

export function wikiRoutes({ w, db, avisa, exige, notasDoEscopo }: RouteContext) {
  const pageSchema = z.object({
    titulo: z.string().trim().min(1).max(120),
    corpo: z.string().max(60_000).default(''),
    slug: z
      .string()
      .trim()
      .max(60)
      .transform((s) => nomeDeSlug(s))
      .optional(),
    fixada: z.boolean().optional(),
    sempre: z.boolean().optional(),
    tipo: z.string().trim().min(1).max(40).optional(),
    resumo: z.string().trim().max(200).optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
    setorId: z.string().nullable().optional(),
    estado: listAcceptingOld('pages.state', ['active', 'archived']).optional(),
  })

  const checkNote = (
    ws: Workspace,
    b: { titulo?: string | undefined; resumo?: string | undefined; corpo?: string | undefined },
  ) => {
    const reasons = checkSensitive(
      [b.titulo, b.resumo, b.corpo].filter(Boolean).join('\n'),
      ws.ajustes.cerebro.nuncaGuardar,
    )
    if (reasons.length)
      throw new RequestError(400, 'Cannot save: {reasons}.', { reasons: reasons.join('; ') })
  }

  w.get('/wiki', (c) => c.json(notasDoEscopo(c, db.pages(c.get('workspace').id))))

  w.get('/brain/search', (c) => {
    const ws = c.get('workspace')
    const q = (c.req.query('q') ?? '').slice(0, 200)
    const type = c.req.query('tipo')
    const found = db.brainSearch(ws.id, q, {
      ...(type ? { tipo: type } : {}),
      limite: 30,
      estados: ['active', 'suggested'],
    })
    const visible = new Set(
      notasDoEscopo(
        c,
        found.map((x) => x.nota),
      ).map((n) => n.id),
    )
    return c.json(
      found.filter((x) => visible.has(x.nota.id)).map(({ nota, trecho }) => ({ id: nota.id, trecho })),
    )
  })

  w.get('/brain/health', (c) => {
    const ws = c.get('workspace')
    return c.json(healthOf(db.pages(ws.id), ws.ajustes.cerebro))
  })

  w.post('/wiki/:id/review', async (c) => {
    exige(c, 'memoria.revisar')
    const ws = c.get('workspace')
    const p = ofWs(db.page(c.req.param('id')), ws)
    const b = await body(c, z.object({ acao: z.enum(['aceitar', 'descartar']) }))
    const who = { editorTipo: 'person' as const, editorId: c.get('pessoa').id }
    let fresh: typeof p | null = p
    if (p.estado === 'suggested') {
      if (b.acao === 'aceitar')
        fresh = db.updatePage(p.id, { estado: 'active', revisadaEm: Date.now(), ...who })
      else {
        db.deletePage(p.id)
        fresh = null
      }
    } else if (p.proposta) {
      fresh =
        b.acao === 'aceitar'
          ? db.updatePage(p.id, {
              titulo: p.proposta.titulo,
              resumo: p.proposta.resumo,
              corpo: p.proposta.corpo,
              proposta: null,
              ...who,
            })
          : db.updatePage(p.id, { proposta: null, revisadaEm: p.revisadaEm, ...who })
    } else throw new RequestError(409, 'There is nothing to review in this note.')
    db.register({
      workspaceId: ws.id,
      tipo: b.acao === 'aceitar' ? 'cerebro.aceito' : 'cerebro.descartado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `${b.acao === 'aceitar' ? 'Accepted' : 'Dismissed'} the suggestion on "${p.titulo}"`,
      dados: { paginaId: p.id },
    })
    avisa(ws.id, fresh ? { tipo: 'pagina', pagina: fresh } : { tipo: 'pagina', pagina: p, removida: true })
    return c.json(fresh ?? { ok: true })
  })

  w.post('/wiki/:id/confirm', (c) => {
    exige(c, 'wiki.editar')
    const ws = c.get('workspace')
    const p = ofWs(db.page(c.req.param('id')), ws)
    const fresh = db.updatePage(p.id, {
      revisadaEm: Date.now(),
      editorTipo: p.editorTipo,
      editorId: p.editorId,
    })
    if (fresh) avisa(ws.id, { tipo: 'pagina', pagina: fresh })
    return c.json(fresh)
  })

  w.get('/brain/export', (c) => {
    const ws = c.get('workspace')
    const r = ws.ajustes.cerebro
    return c.json({
      regras: r,
      arquivos: db
        .pages(ws.id)
        .filter((n) => n.estado !== 'suggested')
        .map((n) => forMarkdown(n, r)),
    })
  })

  w.post('/brain/import', async (c) => {
    exige(c, 'wiki.editar')
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const b = await body(
      c,
      z.object({
        arquivos: z
          .array(z.object({ caminho: z.string().max(400), conteudo: z.string().max(200_000) }))
          .max(2000),
      }),
    )
    let created = 0
    let updated = 0
    const declined: { caminho: string; motivo: string }[] = []
    for (const a of b.arquivos) {
      if (!/\.md$/i.test(a.caminho)) continue
      const n = ofMarkdown(a.caminho, a.conteudo, ws.ajustes.cerebro)
      const reasons = checkSensitive(`${n.titulo}\n${n.resumo}\n${n.corpo}`, ws.ajustes.cerebro.nuncaGuardar)
      if (reasons.length) {
        declined.push({ caminho: a.caminho, motivo: reasons.join('; ') })
        continue
      }
      const exist = db.pageBySlug(ws.id, n.slug)
      const data = {
        titulo: n.titulo.slice(0, 120),
        resumo: n.resumo.slice(0, 200),
        corpo: n.corpo.slice(0, 60_000),
        tipo: n.tipo,
        tags: n.tags.slice(0, 20),
        ...(n.sempre ? { sempre: true } : {}),
      }
      if (exist) {
        db.updatePage(exist.id, { ...data, editorTipo: 'person', editorId: p.id })
        updated++
      } else {
        db.createPage({ workspaceId: ws.id, slug: n.slug, ...data, autorTipo: 'person', autorId: p.id })
        created++
      }
    }
    db.register({
      workspaceId: ws.id,
      tipo: 'cerebro.importado',
      atorTipo: 'person',
      atorId: p.id,
      resumo: `Imported ${created + updated} notes into the brain`,
      dados: { criadas: created, atualizadas: updated, recusadas: declined.length },
    })
    for (const n of db.pages(ws.id)) avisa(ws.id, { tipo: 'pagina', pagina: n })
    return c.json({ criadas: created, atualizadas: updated, recusadas: declined })
  })

  w.get('/wiki/:id', (c) => c.json(ofWs(db.page(c.req.param('id')), c.get('workspace'))))

  w.post('/wiki', async (c) => {
    exige(c, 'wiki.editar')
    const ws = c.get('workspace')
    const b = await body(c, pageSchema)
    const base = b.slug || nomeDeSlug(b.titulo) || 'pagina'
    if (b.slug && db.pageBySlug(ws.id, b.slug))
      throw new RequestError(409, 'The page {slug} already exists.', { slug: b.slug })
    checkNote(ws, b)
    if (b.setorId) ofWs(db.department(b.setorId), ws)
    const p = db.createPage({
      workspaceId: ws.id,
      slug: slugLivre(db, ws.id, base),
      titulo: b.titulo,
      corpo: b.corpo,
      tipo: b.tipo ?? 'nota',
      resumo: b.resumo ?? '',
      tags: b.tags ?? [],
      setorId: b.setorId ?? null,
      sempre: b.sempre ?? false,
      autorTipo: 'person',
      autorId: c.get('pessoa').id,
    })
    db.register({
      workspaceId: ws.id,
      tipo: 'wiki.criada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Created the page ${p.titulo} in the wiki`,
      dados: { paginaId: p.id },
    })
    avisa(ws.id, { tipo: 'pagina', pagina: p })
    return c.json(p, 201)
  })

  w.patch('/wiki/:id', async (c) => {
    exige(c, 'wiki.editar')
    const ws = c.get('workspace')
    const p = ofWs(db.page(c.req.param('id')), ws)
    const b = await body(c, pageSchema.partial())
    if (b.slug !== undefined && !b.slug) throw new RequestError(400, 'Invalid address.')
    if (b.slug && b.slug !== p.slug && db.pageBySlug(ws.id, b.slug))
      throw new RequestError(409, 'The page {slug} already exists.', { slug: b.slug })
    checkNote(ws, b)
    if (b.setorId) ofWs(db.department(b.setorId), ws)
    const fresh = db.updatePage(p.id, {
      ...b,
      editorTipo: 'person',
      editorId: c.get('pessoa').id,
    })
    if (fresh) avisa(ws.id, { tipo: 'pagina', pagina: fresh })
    return c.json(fresh)
  })

  w.delete('/wiki/:id', (c) => {
    exige(c, 'wiki.editar')
    const ws = c.get('workspace')
    const p = ofWs(db.page(c.req.param('id')), ws)
    db.deletePage(p.id)
    db.register({
      workspaceId: ws.id,
      tipo: 'wiki.apagada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Deleted the page ${p.titulo} from the wiki`,
      dados: { paginaId: p.id },
    })
    avisa(ws.id, { tipo: 'pagina', pagina: p, removida: true })
    return c.json({ ok: true })
  })
}
