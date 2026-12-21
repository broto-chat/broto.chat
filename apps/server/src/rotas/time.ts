import {
  type Agente,
  caminhoDoClaudeCode,
  IDS_DE_PROVEDOR,
  LIMITES_PACOTE,
  lePacote,
  pacoteDoClaudeCode,
  pacoteEmTrecho,
} from '@broto/tipos'
import { z } from 'zod'
import { exportaTime } from '../exportaTime'
import type { Contexto } from '../http/contexto'
import { corpo, ErroPedido } from '../http/pedido'
import { aplica, cerebroDosImportados, contagem, planeja } from '../importaTime'
import { arquivosDoGithub, comTokenSePreciso, leLinkDoGithub } from '../skillsDoGithub'

export function rotas({ w, db, avisa, motor, exige, buscaGithub, tokenGithub }: Contexto) {
  const esquemaTime = z.object({
    arquivo: z.unknown(),
    escolha: z.array(z.string().max(500)).max(20_000).optional(),
    cerebro: z
      .object({
        provedor: z.enum(IDS_DE_PROVEDOR),
        modelo: z.string().trim().min(1).max(120),
      })
      .optional(),
  })
  const leTime = (arquivo: unknown) => {
    const r = lePacote(arquivo)
    if (!r.ok) throw new ErroPedido(400, r.erro)
    const p = r.pacote
    if (
      p.agentes.length > LIMITES_PACOTE.agentes ||
      p.habilidades.length > LIMITES_PACOTE.habilidades ||
      p.canais.length > LIMITES_PACOTE.canais ||
      p.rotinas.length > LIMITES_PACOTE.rotinas ||
      p.memorias.length > LIMITES_PACOTE.memorias
    )
      throw new ErroPedido(400, 'The file exceeds the limits of an import (200 agents, 1,000 routines).')
    return r
  }
  const depsImporta = {
    db,
    direta: (wsId: string, pessoaId: string, a: Agente) => motor.direta(wsId, pessoaId, a),
    avisa: avisa as never,
  }

  w.post('/time/previa', async (c) => {
    exige(c, 'agentes.criar')
    const ws = c.get('workspace')
    const b = await corpo(c, esquemaTime)
    const r = leTime(b.arquivo)
    const itens = planeja(depsImporta, ws, c.get('pessoa').id, { pacote: r.pacote, escolha: b.escolha })
    return c.json({
      de: r.de,
      origem: r.pacote.origem,
      pacote: pacoteEmTrecho(r.pacote),
      itens,
      deFora: r.pacote.deFora,
      cerebro: cerebroDosImportados(db, ws),
    })
  })

  w.post('/time/claude-code/github', async (c) => {
    exige(c, 'agentes.criar')
    const b = await corpo(c, z.object({ url: z.string().trim().min(1).max(500) }))
    const link = leLinkDoGithub(b.url)
    if (!link) throw new ErroPedido(400, 'Paste the link to a GitHub repository (github.com/owner/repo).')
    let lido: Awaited<ReturnType<typeof arquivosDoGithub>> & { comAppDoGithub: boolean }
    try {
      lido = await comTokenSePreciso(
        (token) => arquivosDoGithub(link, caminhoDoClaudeCode, 300, buscaGithub ?? fetch, token),
        () => tokenGithub(c.get('workspace').id),
      )
    } catch (erro) {
      throw new ErroPedido(502, 'Could not read GitHub: {reason}.', { reason: (erro as Error).message })
    }
    const pacote = pacoteDoClaudeCode(lido.arquivos, { ref: lido.fonte, nome: `${link.dono}/${link.repo}` })
    if (!pacote.agentes.length && !pacote.habilidades.length)
      throw new ErroPedido(404, 'No Claude Code agent or skill in {source} (looked in .claude/).', {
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

  w.post('/time/importar', async (c) => {
    exige(c, 'agentes.criar')
    const ws = c.get('workspace')
    const b = await corpo(c, esquemaTime)
    const r = leTime(b.arquivo)
    const itens = aplica(depsImporta, ws, c.get('pessoa').id, {
      pacote: r.pacote,
      escolha: b.escolha,
      cerebro: b.cerebro,
    })
    return c.json({ itens, contagem: contagem(itens) })
  })

  w.get('/time/importados', (c) => {
    exige(c, 'agentes.criar')
    return c.json({ pacotes: db.pacotesImportados(c.get('workspace').id) })
  })

  w.get('/time/exportar', (c) => {
    exige(c, 'workspace.ajustes')
    const ws = c.get('workspace')
    const dia = new Date().toISOString().slice(0, 10)
    db.registra({
      workspaceId: ws.id,
      tipo: 'time.exportado',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: 'Exportou o time',
      dados: {},
    })
    return c.json(exportaTime(db, ws), 200, {
      'content-disposition': `attachment; filename="time-${dia}.broto.json"`,
    })
  })
}
