import { AttachmentTable } from '@broto/db/skillAttachments'
import { nomeDeHabilidade } from '@broto/engine'
import { forSkillMd, type Id, ofSkillMd } from '@broto/types'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { tr } from '../http/language'
import { body, ofWs, RequestError } from '../http/request'
import { skillSchema } from '../http/schemas'
import { achaSkills, comTokenSePreciso, leLinkDoGithub } from '../skillsDoGithub'

export function rotas({ w, db, avisa, buscaGithub, tokenGithub }: RouteContext) {
  w.get('/skills', (c) => c.json(db.skills(c.get('workspace').id, true)))

  w.post('/skills', async (c) => {
    const ws = c.get('workspace')
    const b = await body(c, skillSchema)
    if (b.agenteId) ofWs(db.agent(b.agenteId), ws)
    if (db.skillByName(ws.id, b.nome, true))
      throw new RequestError(409, 'The skill /{name} already exists.', { name: b.nome })
    const h = db.createSkill({ workspaceId: ws.id, ...b })
    avisa(ws.id, { tipo: 'habilidade', habilidade: h })
    return c.json(h, 201)
  })

  w.patch('/skills/:id', async (c) => {
    const ws = c.get('workspace')
    const h = ofWs(db.skill(c.req.param('id')), ws)
    const b = await body(c, skillSchema.partial())
    if (b.nome && b.nome !== h.nome && db.skillByName(ws.id, b.nome, true))
      throw new RequestError(409, 'The skill /{name} already exists.', { name: b.nome })
    const enviado = (await c.req.json().catch(() => ({}))) as Record<string, unknown>
    const mudancas = Object.fromEntries(Object.entries(b).filter(([k]) => k in enviado))
    const nova = db.updateSkill(h.id, mudancas)
    if (nova) avisa(ws.id, { tipo: 'habilidade', habilidade: nova })
    return c.json(nova)
  })

  w.get('/skills/:id/skill', (c) => {
    const h = ofWs(db.skill(c.req.param('id')), c.get('workspace'))
    c.header('content-type', 'text/markdown; charset=utf-8')
    c.header('content-disposition', `attachment; filename="${h.nome}.SKILL.md"`)
    return c.body(forSkillMd(h))
  })

  w.post('/skills/import', async (c) => {
    const ws = c.get('workspace')
    const b = await body(
      c,
      z.object({ texto: z.string().min(1).max(60_000), agenteId: z.string().nullable().default(null) }),
    )
    if (b.agenteId) ofWs(db.agent(b.agenteId), ws)
    let lida: ReturnType<typeof ofSkillMd>
    try {
      lida = ofSkillMd(b.texto)
    } catch (erro) {
      throw new RequestError(400, 'Could not read the skill: {reason}.', { reason: erro as Error })
    }
    const nome = nomeDeHabilidade(lida.nome)
    if (db.skillByName(ws.id, nome, true))
      throw new RequestError(409, 'The skill /{name} already exists.', { name: nome })
    const h = db.createSkill({ workspaceId: ws.id, ...lida, nome, agenteId: b.agenteId })
    avisa(ws.id, { tipo: 'habilidade', habilidade: h })
    return c.json(h, 201)
  })

  const linkDeSkills = (url: string) => {
    const link = leLinkDoGithub(url)
    if (!link)
      throw new RequestError(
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
      if (erro instanceof RequestError) throw erro
      throw new RequestError(502, 'Could not read GitHub: {reason}.', { reason: erro as Error })
    }
  }
  const esquemaLinkSkills = z.object({ url: z.string().trim().min(1).max(500) })

  w.post('/skills/github/preview', async (c) => {
    const ws = c.get('workspace')
    const b = await body(c, esquemaLinkSkills)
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
          existe: Boolean(db.skillByName(ws.id, nome, true)),
        }
      }),
    })
  })

  w.post('/skills/github/import', async (c) => {
    const ws = c.get('workspace')
    const b = await body(
      c,
      esquemaLinkSkills.extend({
        caminhos: z.array(z.string().max(500)).min(1).max(50),
        agenteId: z.string().nullable().default(null),
      }),
    )
    if (b.agenteId) ofWs(db.agent(b.agenteId), ws)
    const a = await achaNoGithub(b.url, ws.id)
    const querem = new Set(b.caminhos)
    const criadas: ReturnType<typeof db.createSkill>[] = []
    const puladas: { nome: string; motivo: string }[] = []
    for (const s of a.skills) {
      if (!querem.has(s.caminho)) continue
      const nome = nomeDeHabilidade(s.nome)
      if (db.skillByName(ws.id, nome, true)) {
        puladas.push({ nome, motivo: tr(c, 'already exists') })
        continue
      }
      const { caminho: _caminho, anexos, ...lida } = s
      const h = db.createSkill({ workspaceId: ws.id, ...lida, nome, agenteId: b.agenteId })
      new AttachmentTable(db).swap(h.id, anexos)
      avisa(ws.id, { tipo: 'habilidade', habilidade: h })
      criadas.push(h)
    }
    if (criadas.length)
      db.register({
        workspaceId: ws.id,
        tipo: 'habilidade.importada',
        atorTipo: 'person',
        atorId: c.get('pessoa').id,
        resumo: `${criadas.length === 1 ? 'Skill imported' : `${criadas.length} skills imported`} from ${a.fonte}`,
        dados: { fonte: a.fonte, nomes: criadas.map((h) => h.nome) },
      })
    return c.json({ criadas, puladas }, criadas.length ? 201 : 200)
  })

  w.delete('/skills/:id', (c) => {
    const ws = c.get('workspace')
    const h = ofWs(db.skill(c.req.param('id')), ws)
    db.deleteSkill(h.id)
    avisa(ws.id, { tipo: 'habilidade', habilidade: h, removida: true })
    return c.json({ ok: true })
  })

  w.post('/skills/:id/activate', (c) => {
    const ws = c.get('workspace')
    const h = ofWs(db.skill(c.req.param('id')), ws)
    if (h.estado !== 'proposed') throw new RequestError(409, 'This skill is already active.')
    const nova = db.enableSkill(h.id)
    db.register({
      workspaceId: ws.id,
      tipo: 'habilidade.ativada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Turned on the skill /${h.nome} (version ${h.versao ?? 1})`,
      dados: { habilidadeId: h.id },
    })
    if (nova) avisa(ws.id, { tipo: 'habilidade', habilidade: nova })
    return c.json(nova)
  })
}
