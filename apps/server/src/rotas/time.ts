import {
  type Agent,
  claudeCodePackage,
  claudeCodePath,
  PACKAGE_LIMITS,
  PROVIDER_IDS,
  readPackage,
  snippetPackage,
} from '@broto/types'
import { z } from 'zod'
import { exportaTime } from '../exportaTime'
import type { RouteContext } from '../http/context'
import { body, RequestError } from '../http/request'
import { aplica, cerebroDosImportados, contagem, planeja } from '../importaTime'
import { arquivosDoGithub, comTokenSePreciso, leLinkDoGithub } from '../skillsDoGithub'

export function rotas({ w, db, avisa, motor, exige, buscaGithub, tokenGithub }: RouteContext) {
  const esquemaTime = z.object({
    arquivo: z.unknown(),
    escolha: z.array(z.string().max(500)).max(20_000).optional(),
    cerebro: z
      .object({
        provedor: z.enum(PROVIDER_IDS),
        modelo: z.string().trim().min(1).max(120),
      })
      .optional(),
  })
  const leTime = (arquivo: unknown) => {
    const r = readPackage(arquivo)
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
  const depsImporta = {
    db,
    direta: (wsId: string, pessoaId: string, a: Agent) => motor.direct(wsId, pessoaId, a),
    avisa: avisa as never,
  }

  w.post('/team/preview', async (c) => {
    exige(c, 'agentes.criar')
    const ws = c.get('workspace')
    const b = await body(c, esquemaTime)
    const r = leTime(b.arquivo)
    const itens = planeja(depsImporta, ws, c.get('pessoa').id, { pacote: r.pacote, escolha: b.escolha })
    return c.json({
      de: r.de,
      origem: r.pacote.origem,
      pacote: snippetPackage(r.pacote),
      itens,
      deFora: r.pacote.deFora,
      cerebro: cerebroDosImportados(db, ws),
    })
  })

  w.post('/team/claude-code/github', async (c) => {
    exige(c, 'agentes.criar')
    const b = await body(c, z.object({ url: z.string().trim().min(1).max(500) }))
    const link = leLinkDoGithub(b.url)
    if (!link) throw new RequestError(400, 'Paste the link to a GitHub repository (github.com/owner/repo).')
    let lido: Awaited<ReturnType<typeof arquivosDoGithub>> & { comAppDoGithub: boolean }
    try {
      lido = await comTokenSePreciso(
        (token) => arquivosDoGithub(link, claudeCodePath, 300, buscaGithub ?? fetch, token),
        () => tokenGithub(c.get('workspace').id),
      )
    } catch (erro) {
      throw new RequestError(502, 'Could not read GitHub: {reason}.', { reason: erro as Error })
    }
    const pacote = claudeCodePackage(lido.arquivos, { ref: lido.fonte, nome: `${link.dono}/${link.repo}` })
    if (!pacote.agentes.length && !pacote.habilidades.length)
      throw new RequestError(404, 'No Claude Code agent or skill in {source} (looked in .claude/).', {
        source: lido.fonte,
      })
    return c.json({
      pacote,
      falhas: lido.falhas,
      cortadas: lido.cortadas,
      comAppDoGithub: lido.comAppDoGithub,
      cota: lido.cota,
      lidos: lido.arquivos.length,
    })
  })

  w.post('/team/import', async (c) => {
    exige(c, 'agentes.criar')
    const ws = c.get('workspace')
    const b = await body(c, esquemaTime)
    const r = leTime(b.arquivo)
    const itens = aplica(depsImporta, ws, c.get('pessoa').id, {
      pacote: r.pacote,
      escolha: b.escolha,
      cerebro: b.cerebro,
    })
    return c.json({ itens, contagem: contagem(itens) })
  })

  w.get('/team/imported', (c) => {
    exige(c, 'agentes.criar')
    return c.json({ pacotes: db.importedPackages(c.get('workspace').id) })
  })

  w.get('/team/export', (c) => {
    exige(c, 'workspace.ajustes')
    const ws = c.get('workspace')
    const dia = new Date().toISOString().slice(0, 10)
    db.register({
      workspaceId: ws.id,
      tipo: 'time.exportado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: 'Exported the team',
      dados: {},
    })
    return c.json(exportaTime(db, ws), 200, {
      'content-disposition': `attachment; filename="time-${dia}.broto.json"`,
    })
  })
}
