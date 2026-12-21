import { TabelaAnexos } from '@broto/db/anexosDaHabilidade'
import { nomeDeHabilidade } from '@broto/motor'
import { deSkillMd, type Id, paraSkillMd } from '@broto/tipos'
import { z } from 'zod'
import type { Contexto } from '../http/contexto'
import { esquemaHabilidade } from '../http/esquemas'
import { tr } from '../http/idioma'
import { corpo, doWs, ErroPedido } from '../http/pedido'
import { achaSkills, comTokenSePreciso, leLinkDoGithub } from '../skillsDoGithub'

export function rotas({ w, db, avisa, buscaGithub, tokenGithub }: Contexto) {
  w.get('/habilidades', (c) => c.json(db.habilidades(c.get('workspace').id, true)))

  w.post('/habilidades', async (c) => {
    const ws = c.get('workspace')
    const b = await corpo(c, esquemaHabilidade)
    if (b.agenteId) doWs(db.agente(b.agenteId), ws)
    if (db.habilidadePorNome(ws.id, b.nome, true))
      throw new ErroPedido(409, 'The skill /{name} already exists.', { name: b.nome })
    const h = db.criaHabilidade({ workspaceId: ws.id, ...b })
    avisa(ws.id, { tipo: 'habilidade', habilidade: h })
    return c.json(h, 201)
  })

  w.patch('/habilidades/:id', async (c) => {
    const ws = c.get('workspace')
    const h = doWs(db.habilidade(c.req.param('id')), ws)
    const b = await corpo(c, esquemaHabilidade.partial())
    if (b.nome && b.nome !== h.nome && db.habilidadePorNome(ws.id, b.nome, true))
      throw new ErroPedido(409, 'The skill /{name} already exists.', { name: b.nome })
    const enviado = (await c.req.json().catch(() => ({}))) as Record<string, unknown>
    const mudancas = Object.fromEntries(Object.entries(b).filter(([k]) => k in enviado))
    const nova = db.atualizaHabilidade(h.id, mudancas)
    if (nova) avisa(ws.id, { tipo: 'habilidade', habilidade: nova })
    return c.json(nova)
  })

  w.get('/habilidades/:id/skill', (c) => {
    const h = doWs(db.habilidade(c.req.param('id')), c.get('workspace'))
    c.header('content-type', 'text/markdown; charset=utf-8')
    c.header('content-disposition', `attachment; filename="${h.nome}.SKILL.md"`)
    return c.body(paraSkillMd(h))
  })

  w.post('/habilidades/importar', async (c) => {
    const ws = c.get('workspace')
    const b = await corpo(
      c,
      z.object({ texto: z.string().min(1).max(60_000), agenteId: z.string().nullable().default(null) }),
    )
    if (b.agenteId) doWs(db.agente(b.agenteId), ws)
    let lida: ReturnType<typeof deSkillMd>
    try {
      lida = deSkillMd(b.texto)
    } catch (erro) {
      throw new ErroPedido(400, 'Could not read the skill: {reason}.', { reason: erro as Error })
    }
    const nome = nomeDeHabilidade(lida.nome)
    if (db.habilidadePorNome(ws.id, nome, true))
      throw new ErroPedido(409, 'The skill /{name} already exists.', { name: nome })
    const h = db.criaHabilidade({ workspaceId: ws.id, ...lida, nome, agenteId: b.agenteId })
    avisa(ws.id, { tipo: 'habilidade', habilidade: h })
    return c.json(h, 201)
  })

  const linkDeSkills = (url: string) => {
    const link = leLinkDoGithub(url)
    if (!link)
      throw new ErroPedido(
        400,
        'Paste the link to a GitHub repository, folder or SKILL.md (github.com/owner/repo).',
      )
    return link
  }
  const achaNoGithub = async (url: string, ws: Id) => {
    const link = linkDeSkills(url)
    try {
      return await comTokenSePreciso(
        (token) => achaSkills(link, buscaGithub ?? fetch, token),
        () => tokenGithub(ws),
      )
    } catch (erro) {
      if (erro instanceof ErroPedido) throw erro
      throw new ErroPedido(502, 'Could not read GitHub: {reason}.', { reason: erro as Error })
    }
  }
  const esquemaLinkSkills = z.object({ url: z.string().trim().min(1).max(500) })

  w.post('/habilidades/github/previa', async (c) => {
    const ws = c.get('workspace')
    const b = await corpo(c, esquemaLinkSkills)
    const a = await achaNoGithub(b.url, ws.id)
    return c.json({
      fonte: a.fonte,
      comAppDoGithub: a.comAppDoGithub,
      cortadas: a.cortadas,
      falhas: a.falhas,
      skills: a.skills.map((s) => {
        const nome = nomeDeHabilidade(s.nome)
        return {
          caminho: s.caminho,
          nome,
          titulo: s.titulo,
          descricao: s.descricao,
          anexos: s.anexos.length,
          existe: Boolean(db.habilidadePorNome(ws.id, nome, true)),
        }
      }),
    })
  })

  w.post('/habilidades/github/importar', async (c) => {
    const ws = c.get('workspace')
    const b = await corpo(
      c,
      esquemaLinkSkills.extend({
        caminhos: z.array(z.string().max(500)).min(1).max(50),
        agenteId: z.string().nullable().default(null),
      }),
    )
    if (b.agenteId) doWs(db.agente(b.agenteId), ws)
    const a = await achaNoGithub(b.url, ws.id)
    const querem = new Set(b.caminhos)
    const criadas: ReturnType<typeof db.criaHabilidade>[] = []
    const puladas: { nome: string; motivo: string }[] = []
    for (const s of a.skills) {
      if (!querem.has(s.caminho)) continue
      const nome = nomeDeHabilidade(s.nome)
      if (db.habilidadePorNome(ws.id, nome, true)) {
        puladas.push({ nome, motivo: tr(c, 'already exists') })
        continue
      }
      const { caminho: _caminho, anexos, ...lida } = s
      const h = db.criaHabilidade({ workspaceId: ws.id, ...lida, nome, agenteId: b.agenteId })
      new TabelaAnexos(db).troca(h.id, anexos)
      avisa(ws.id, { tipo: 'habilidade', habilidade: h })
      criadas.push(h)
    }
    if (criadas.length)
      db.registra({
        workspaceId: ws.id,
        tipo: 'habilidade.importada',
        atorTipo: 'pessoa',
        atorId: c.get('pessoa').id,
        resumo: `${criadas.length === 1 ? 'Habilidade importada' : `${criadas.length} habilidades importadas`} de ${a.fonte}`,
        dados: { fonte: a.fonte, nomes: criadas.map((h) => h.nome) },
      })
    return c.json({ criadas, puladas }, criadas.length ? 201 : 200)
  })

  w.delete('/habilidades/:id', (c) => {
    const ws = c.get('workspace')
    const h = doWs(db.habilidade(c.req.param('id')), ws)
    db.apagaHabilidade(h.id)
    avisa(ws.id, { tipo: 'habilidade', habilidade: h, removida: true })
    return c.json({ ok: true })
  })

  w.post('/habilidades/:id/ativar', (c) => {
    const ws = c.get('workspace')
    const h = doWs(db.habilidade(c.req.param('id')), ws)
    if (h.estado !== 'proposta') throw new ErroPedido(409, 'This skill is already active.')
    const nova = db.ativaHabilidade(h.id)
    db.registra({
      workspaceId: ws.id,
      tipo: 'habilidade.ativada',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: `Turned on the skill /${h.nome} (version ${h.versao ?? 1})`,
      dados: { habilidadeId: h.id },
    })
    if (nova) avisa(ws.id, { tipo: 'habilidade', habilidade: nova })
    return c.json(nova)
  })
}
