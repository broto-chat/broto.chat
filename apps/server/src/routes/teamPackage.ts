import { permissoesDaPessoa } from '@broto/engine'
import {
  type Agent,
  canSpeak,
  claudeCodePackage,
  claudeCodePath,
  maintainsItem,
  PACKAGE_LIMITS,
  PROVIDER_IDS,
  readPackage,
  snippetPackage,
  type Workspace,
} from '@broto/types'
import { z } from 'zod'
import { exportTeam } from '../exportTeam'
import { githubFiles, readGithubLink, withTokenIfNeeded } from '../githubSkills'
import type { RouteContext } from '../http/context'
import { body, RequestError } from '../http/request'
import { apply, count, importedBrain, plan } from '../importTeam'

export function teamPackageRoutes({
  w,
  db,
  avisa,
  motor,
  exige,
  buscaGithub,
  tokenGithub,
  visaoDe,
  contextoDe,
}: RouteContext) {
  const teamSchema = z.object({
    arquivo: z.unknown(),
    escolha: z.array(z.string().max(500)).max(20_000).optional(),
    cerebro: z
      .object({
        provedor: z.enum(PROVIDER_IDS),
        modelo: z.string().trim().min(1).max(120),
      })
      .optional(),
  })
  const readTeam = (file: unknown) => {
    const r = readPackage(file)
    if (!r.ok) throw new RequestError(400, r.erro)
    const p = r.pacote
    if (
      p.agentes.length > PACKAGE_LIMITS.agentes ||
      p.habilidades.length > PACKAGE_LIMITS.habilidades ||
      p.canais.length > PACKAGE_LIMITS.canais ||
      p.rotinas.length > PACKAGE_LIMITS.rotinas ||
      p.memorias.length > PACKAGE_LIMITS.memorias
    )
      throw new RequestError(400, 'The file exceeds the limits of an import (200 agents, 1,000 routines).')
    return r
  }
  const depsImport = {
    db,
    direta: (wsId: string, personId: string, a: Agent) => motor.direct(wsId, personId, a),
    avisa: avisa as never,
    agentAccess: (ws: Workspace, personId: string, a: Agent) => ({
      usable: visaoDe(ws, personId).ve(a.id) && canSpeak(personId, a, contextoDe(ws, personId)),
      maintains: (item: { createdBy?: string }) =>
        maintainsItem(personId, item, a, permissoesDaPessoa(db, ws, personId)),
    }),
  }

  w.post('/team/preview', async (c) => {
    exige(c, 'agentes.criar')
    const ws = c.get('workspace')
    const b = await body(c, teamSchema)
    const r = readTeam(b.arquivo)
    const items = plan(depsImport, ws, c.get('pessoa').id, { pacote: r.pacote, escolha: b.escolha })
    return c.json({
      de: r.de,
      origem: r.pacote.origem,
      pacote: snippetPackage(r.pacote),
      itens: items,
      deFora: r.pacote.deFora,
      cerebro: importedBrain(db, ws),
    })
  })

  w.post('/team/claude-code/github', async (c) => {
    exige(c, 'agentes.criar')
    const b = await body(c, z.object({ url: z.string().trim().min(1).max(500) }))
    const link = readGithubLink(b.url)
    if (!link) throw new RequestError(400, 'Paste the link to a GitHub repository (github.com/owner/repo).')
    let read: Awaited<ReturnType<typeof githubFiles>> & { comAppDoGithub: boolean }
    try {
      read = await withTokenIfNeeded(
        (token) => githubFiles(link, claudeCodePath, 300, buscaGithub ?? fetch, token),
        () => tokenGithub(c.get('workspace').id),
      )
    } catch (error) {
      throw new RequestError(502, 'Could not read GitHub: {reason}.', { reason: error as Error })
    }
    const bundle = claudeCodePackage(read.arquivos, { ref: read.fonte, nome: `${link.dono}/${link.repo}` })
    if (!bundle.agentes.length && !bundle.habilidades.length)
      throw new RequestError(404, 'No Claude Code agent or skill in {source} (looked in .claude/).', {
        source: read.fonte,
      })
    return c.json({
      pacote: bundle,
      falhas: read.falhas,
      cortadas: read.cortadas,
      comAppDoGithub: read.comAppDoGithub,
      cota: read.cota,
      lidos: read.arquivos.length,
    })
  })

  w.post('/team/import', async (c) => {
    exige(c, 'agentes.criar')
    const ws = c.get('workspace')
    const b = await body(c, teamSchema)
    const r = readTeam(b.arquivo)
    const items = apply(depsImport, ws, c.get('pessoa').id, {
      pacote: r.pacote,
      escolha: b.escolha,
      cerebro: b.cerebro,
    })
    return c.json({ itens: items, contagem: count(items) })
  })

  w.get('/team/imported', (c) => {
    exige(c, 'agentes.criar')
    return c.json({ pacotes: db.importedPackages(c.get('workspace').id) })
  })

  w.get('/team/export', (c) => {
    exige(c, 'workspace.ajustes')
    const ws = c.get('workspace')
    const day = new Date().toISOString().slice(0, 10)
    db.register({
      workspaceId: ws.id,
      tipo: 'time.exportado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: 'Exported the team',
      dados: {},
    })
    const { team, hidden } = exportTeam(db, ws)
    return c.json(team, 200, {
      'content-disposition': `attachment; filename="time-${day}.broto.json"`,
      'x-broto-hidden': String(hidden),
    })
  })
}
