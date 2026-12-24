import { filterSteps, redact, STEP_TYPES, stepInstruction } from '@broto/types'
import type { Context } from 'hono'
import { z } from 'zod'
import { laco } from '../enderecoLocal'
import type { RouteContext } from '../http/context'
import { body, RequestError } from '../http/request'
import { skillSchema } from '../http/schemas'

export function recordingsRoutes({ w, cfg, db, avisa }: RouteContext) {
  const localOnly = () => {
    let host = ''
    try {
      host = new URL(cfg.PUBLIC_URL).hostname
    } catch {}
    if (!laco(host)) throw new RequestError(403, "Recording a task only works on this machine's server.")
  }

  const recordingSchema = z.object({
    titulo: z.string().trim().min(1).max(120),
    passos: z
      .array(
        z.object({
          tipo: z.enum(STEP_TYPES),
          alvo: z.string().trim().max(500),
          valor: z.string().max(2000).optional(),
          campo: z.string().max(40).optional(),
          autocompletar: z.string().max(80).optional(),
        }),
      )
      .min(1)
      .max(200),
  })

  const personRecording = (c: Context, id: string) => {
    const g = db.recording(id)
    if (!g || g.workspaceId !== c.get('workspace').id || g.pessoaId !== c.get('pessoa').id)
      throw new RequestError(404, 'Recording not found (it disappears on its own after 24 hours).')
    return g
  }

  w.post('/recordings', async (c) => {
    localOnly()
    const ws = c.get('workspace')
    const b = await body(c, recordingSchema)
    const steps = filterSteps(b.passos)
    const g = db.createRecording({
      workspaceId: ws.id,
      pessoaId: c.get('pessoa').id,
      titulo: redact(b.titulo),
      passos: steps,
    })
    db.register({
      workspaceId: ws.id,
      tipo: 'gravacao.criada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Recorded a task (${steps.length} steps, ${steps.filter((p) => p.sensivel).length} sensitive)`,
      dados: { gravacaoId: g.id },
    })
    return c.json(g, 201)
  })

  w.get('/recordings/:id', (c) => {
    localOnly()
    return c.json(personRecording(c, c.req.param('id')))
  })

  w.post('/recordings/:id/approve', async (c) => {
    localOnly()
    const ws = c.get('workspace')
    const g = personRecording(c, c.req.param('id'))
    const b = await body(
      c,
      z.object({
        nome: skillSchema.shape.nome,
        titulo: z.string().trim().min(1).max(120).optional(),
        descricao: z.string().trim().max(300).default(''),
      }),
    )
    if (db.skillByName(ws.id, b.nome, true))
      throw new RequestError(409, 'The skill /{name} already exists.', { name: b.nome })
    const h = db.approveRecording(g.id, {
      nome: b.nome,
      titulo: redact(b.titulo ?? g.titulo),
      descricao: redact(b.descricao),
      instrucao: stepInstruction(g.passos),
    })
    db.register({
      workspaceId: ws.id,
      tipo: 'gravacao.aprovada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Approved the recording as the proposed skill /${b.nome}`,
      dados: { habilidadeId: h?.id },
    })
    if (h) avisa(ws.id, { tipo: 'habilidade', habilidade: h })
    return c.json(h, 201)
  })

  w.delete('/recordings/:id', (c) => {
    localOnly()
    const ws = c.get('workspace')
    const g = personRecording(c, c.req.param('id'))
    db.deleteRecording(g.id)
    db.register({
      workspaceId: ws.id,
      tipo: 'gravacao.descartada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: 'Dismissed a recording',
      dados: { gravacaoId: g.id },
    })
    return c.json({ ok: true })
  })
}
