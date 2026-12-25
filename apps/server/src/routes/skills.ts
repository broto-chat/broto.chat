import { createHash } from 'node:crypto'
import { AttachmentTable } from '@broto/db/skillAttachments'
import { nomeDeHabilidade, teachesManager } from '@broto/engine'
import {
  ATTACHMENT_LIMITS,
  asksToRun,
  forSkillMd,
  type Id,
  ofSkillMd,
  type ReadSkill,
  SKILL_FILE,
  type Skill,
  type SkillAttachment,
  type SkillReview,
  type SkillToActivate,
  skillRequests,
} from '@broto/types'
import { z } from 'zod'
import { type ChosenFiles, findSkills, readGithubLink, withTokenIfNeeded } from '../githubSkills'
import type { RouteContext } from '../http/context'
import { tr } from '../http/language'
import { body, ofWs, RequestError } from '../http/request'
import { skillSchema } from '../http/schemas'

function reviewOf(skill: ReadSkill, text: string, attachments: SkillAttachment[]): SkillReview {
  const files = [{ caminho: SKILL_FILE, conteudo: text }, ...attachments]
  return { arquivos: files, ...skillRequests(files, [skill.titulo, skill.descricao, skill.instrucao]) }
}

const digestOf = (agentId: Id | null, files: SkillAttachment[]) =>
  createHash('sha256')
    .update(JSON.stringify([agentId, files.map((f) => [f.caminho, f.conteudo])]))
    .digest('hex')

export function skillsRoutes({ w, db, avisa, buscaGithub, tokenGithub, exige, permissoes }: RouteContext) {
  type Ctx = Parameters<typeof exige>[0]
  const guard = (c: Ctx, agentId: Id | null) => {
    if (teachesManager(db, c.get('workspace'), agentId)) exige(c, 'workspace.ajustes')
  }
  const onlyProposes = (c: Ctx, agentId: Id | null) => {
    if (permissoes(c).has('workspace.ajustes') || !teachesManager(db, c.get('workspace'), agentId))
      return false
    if (agentId) exige(c, 'workspace.ajustes')
    return true
  }
  const create = (proposal: boolean, asked: SkillReview, d: Parameters<typeof db.proposeSkill>[0]) =>
    proposal || asksToRun(asked.pede) ? db.proposeSkill(d) : db.createSkill(d)

  const toActivate = (h: Skill): SkillToActivate => {
    const review = reviewOf(h, forSkillMd(h), new AttachmentTable(db).list(h.id))
    return { ...review, lida: digestOf(h.agenteId, review.arquivos) }
  }

  w.get('/skills', (c) => c.json(db.skills(c.get('workspace').id, true)))

  w.post('/skills', async (c) => {
    const ws = c.get('workspace')
    const b = await body(c, skillSchema)
    if (b.agenteId) ofWs(db.agent(b.agenteId), ws)
    if (db.skillByName(ws.id, b.nome, true))
      throw new RequestError(409, 'The skill /{name} already exists.', { name: b.nome })
    const d = { workspaceId: ws.id, ...b }
    const h = onlyProposes(c, b.agenteId ?? null) ? db.proposeSkill(d) : db.createSkill(d)
    avisa(ws.id, { tipo: 'habilidade', habilidade: h })
    return c.json(h, 201)
  })

  w.patch('/skills/:id', async (c) => {
    const ws = c.get('workspace')
    const h = ofWs(db.skill(c.req.param('id')), ws)
    const b = await body(c, skillSchema.partial())
    if (b.nome && b.nome !== h.nome && db.skillByName(ws.id, b.nome, true))
      throw new RequestError(409, 'The skill /{name} already exists.', { name: b.nome })
    const sent = (await c.req.json().catch(() => ({}))) as Record<string, unknown>
    const changes = Object.fromEntries(Object.entries(b).filter(([k]) => k in sent))
    if (h.estado !== 'proposed') guard(c, h.agenteId)
    if (b.agenteId !== undefined && 'agenteId' in changes) guard(c, b.agenteId)
    const fresh = db.updateSkill(h.id, changes)
    if (fresh) avisa(ws.id, { tipo: 'habilidade', habilidade: fresh })
    return c.json(fresh)
  })

  w.get('/skills/:id/skill', (c) => {
    const h = ofWs(db.skill(c.req.param('id')), c.get('workspace'))
    c.header('content-type', 'text/markdown; charset=utf-8')
    c.header('content-disposition', `attachment; filename="${h.nome}.SKILL.md"`)
    return c.body(forSkillMd(h))
  })

  w.get('/skills/:id/review', (c) => {
    const h = ofWs(db.skill(c.req.param('id')), c.get('workspace'))
    return c.json(toActivate(h))
  })

  w.post('/skills/import', async (c) => {
    const ws = c.get('workspace')
    const b = await body(
      c,
      z.object({ texto: z.string().min(1).max(60_000), agenteId: z.string().nullable().default(null) }),
    )
    if (b.agenteId) ofWs(db.agent(b.agenteId), ws)
    let read: ReturnType<typeof ofSkillMd>
    try {
      read = ofSkillMd(b.texto)
    } catch (error) {
      throw new RequestError(400, 'Could not read the skill: {reason}.', { reason: error as Error })
    }
    const name = nomeDeHabilidade(read.nome)
    if (db.skillByName(ws.id, name, true))
      throw new RequestError(409, 'The skill /{name} already exists.', { name: name })
    const h = create(onlyProposes(c, b.agenteId), reviewOf(read, b.texto, []), {
      workspaceId: ws.id,
      ...read,
      nome: name,
      agenteId: b.agenteId,
    })
    avisa(ws.id, { tipo: 'habilidade', habilidade: h })
    return c.json(h, 201)
  })

  const skillsLink = (url: string) => {
    const link = readGithubLink(url)
    if (!link)
      throw new RequestError(
        400,
        'Paste the link to a GitHub repository, folder or SKILL.md (github.com/owner/repo).',
      )
    return link
  }
  const findInGithub = async (url: string, ws: Id, sha?: string, only?: ChosenFiles) => {
    const parsed = skillsLink(url)
    const link = sha ? { ...parsed, ref: sha } : parsed
    try {
      return await withTokenIfNeeded(
        (token) => findSkills(link, buscaGithub ?? fetch, token, only),
        () => tokenGithub(ws),
      )
    } catch (error) {
      if (error instanceof RequestError) throw error
      throw new RequestError(502, 'Could not read GitHub: {reason}.', { reason: error as Error })
    }
  }
  const skillsLinkSchema = z.object({ url: z.string().trim().min(1).max(500) })

  w.post('/skills/github/preview', async (c) => {
    const ws = c.get('workspace')
    const b = await body(c, skillsLinkSchema)
    const a = await findInGithub(b.url, ws.id)
    return c.json({
      fonte: a.fonte,
      sha: a.sha,
      comAppDoGithub: a.comAppDoGithub,
      cortadas: a.cortadas,
      falhas: a.falhas,
      skills: a.skills.map((s) => {
        const name = nomeDeHabilidade(s.nome)
        return {
          caminho: s.caminho,
          nome: name,
          titulo: s.titulo,
          descricao: s.descricao,
          existe: Boolean(db.skillByName(ws.id, name, true)),
          ...reviewOf(s, s.texto, s.anexos),
        }
      }),
    })
  })

  w.post('/skills/github/import', async (c) => {
    const ws = c.get('workspace')
    const b = await body(
      c,
      skillsLinkSchema.extend({
        skills: z
          .array(
            z.object({
              caminho: z.string().max(500),
              anexos: z.array(z.string().max(ATTACHMENT_LIMITS.caminho)).max(ATTACHMENT_LIMITS.arquivos),
            }),
          )
          .min(1)
          .max(50),
        sha: z.string().regex(/^[0-9a-f]{40}$/),
        agenteId: z.string().nullable().default(null),
      }),
    )
    if (b.agenteId) ofWs(db.agent(b.agenteId), ws)
    const proposal = onlyProposes(c, b.agenteId)
    const chosen: ChosenFiles = new Map(b.skills.map((s) => [s.caminho, new Set(s.anexos)]))
    const a = await findInGithub(b.url, ws.id, b.sha, chosen)
    const created: ReturnType<typeof db.createSkill>[] = []
    const puladas: { nome: string; motivo: string }[] = []
    for (const s of a.skills) {
      const name = nomeDeHabilidade(s.nome)
      if (db.skillByName(ws.id, name, true)) {
        puladas.push({ nome: name, motivo: tr(c, 'already exists') })
        continue
      }
      const { caminho, texto, anexos, ...lida } = s
      if (anexos.length !== chosen.get(caminho)?.size) {
        puladas.push({ nome: name, motivo: tr(c, 'could not read every file the preview showed') })
        continue
      }
      const h = create(proposal, reviewOf(lida, texto, anexos), {
        workspaceId: ws.id,
        ...lida,
        nome: name,
        agenteId: b.agenteId,
        origem: { repositorio: a.repositorio, caminho, commit: a.sha },
      })
      new AttachmentTable(db).swap(h.id, anexos)
      avisa(ws.id, { tipo: 'habilidade', habilidade: h })
      created.push(h)
    }
    if (created.length)
      db.register({
        workspaceId: ws.id,
        tipo: 'habilidade.importada',
        atorTipo: 'person',
        atorId: c.get('pessoa').id,
        resumo: `${created.length === 1 ? 'Skill imported' : `${created.length} skills imported`} from ${a.fonte}`,
        dados: { fonte: a.fonte, sha: a.sha, nomes: created.map((h) => h.nome) },
      })
    return c.json({ criadas: created, puladas }, created.length ? 201 : 200)
  })

  w.delete('/skills/:id', (c) => {
    const ws = c.get('workspace')
    const h = ofWs(db.skill(c.req.param('id')), ws)
    if (h.estado !== 'proposed') guard(c, h.agenteId)
    db.deleteSkill(h.id)
    avisa(ws.id, { tipo: 'habilidade', habilidade: h, removida: true })
    return c.json({ ok: true })
  })

  w.post('/skills/:id/activate', async (c) => {
    const ws = c.get('workspace')
    const b = await body(c, z.object({ confirmo: z.boolean().default(false), lida: z.string().default('') }))
    const h = ofWs(db.skill(c.req.param('id')), ws)
    if (h.estado !== 'proposed') throw new RequestError(409, 'This skill is already active.')
    guard(c, h.agenteId)
    if (!b.confirmo || !b.lida)
      throw new RequestError(400, 'Read the skill and confirm before turning it on.')
    if (b.lida !== toActivate(h).lida)
      throw new RequestError(409, 'The skill changed after you read it. Read it again before turning it on.')
    const fresh = db.enableSkill(h.id)
    db.register({
      workspaceId: ws.id,
      tipo: 'habilidade.ativada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Turned on the skill /${h.nome} (version ${h.versao ?? 1})`,
      dados: { habilidadeId: h.id },
    })
    if (fresh) avisa(ws.id, { tipo: 'habilidade', habilidade: fresh })
    return c.json(fresh)
  })
}
