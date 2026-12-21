import { filtraPassos, instrucaoDosPassos, redige, TIPOS_DE_PASSO } from '@broto/tipos'
import type { Context } from 'hono'
import { z } from 'zod'
import { laco } from '../enderecoLocal'
import type { Contexto } from '../http/contexto'
import { esquemaHabilidade } from '../http/esquemas'
import { corpo, ErroPedido } from '../http/pedido'

export function rotas({ w, cfg, db, avisa }: Contexto) {
  const soLocal = () => {
    let host = ''
    try {
      host = new URL(cfg.PUBLIC_URL).hostname
    } catch {}
    if (!laco(host)) throw new ErroPedido(403, "Recording a task only works on this machine's server.")
  }

  const esquemaGravacao = z.object({
    titulo: z.string().trim().min(1).max(120),
    passos: z
      .array(
        z.object({
          tipo: z.enum(TIPOS_DE_PASSO),
          alvo: z.string().trim().max(500),
          valor: z.string().max(2000).optional(),
          campo: z.string().max(40).optional(),
          autocompletar: z.string().max(80).optional(),
        }),
      )
      .min(1)
      .max(200),
  })

  const gravacaoDaPessoa = (c: Context, id: string) => {
    const g = db.gravacao(id)
    if (!g || g.workspaceId !== c.get('workspace').id || g.pessoaId !== c.get('pessoa').id)
      throw new ErroPedido(404, 'Recording not found (it disappears on its own after 24 hours).')
    return g
  }

  w.post('/gravacoes', async (c) => {
    soLocal()
    const ws = c.get('workspace')
    const b = await corpo(c, esquemaGravacao)
    const passos = filtraPassos(b.passos)
    const g = db.criaGravacao({
      workspaceId: ws.id,
      pessoaId: c.get('pessoa').id,
      titulo: redige(b.titulo),
      passos,
    })
    db.registra({
      workspaceId: ws.id,
      tipo: 'gravacao.criada',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: `Gravou uma tarefa (${passos.length} passos, ${passos.filter((p) => p.sensivel).length} sensíveis)`,
      dados: { gravacaoId: g.id },
    })
    return c.json(g, 201)
  })

  w.get('/gravacoes/:id', (c) => {
    soLocal()
    return c.json(gravacaoDaPessoa(c, c.req.param('id')))
  })

  w.post('/gravacoes/:id/aprovar', async (c) => {
    soLocal()
    const ws = c.get('workspace')
    const g = gravacaoDaPessoa(c, c.req.param('id'))
    const b = await corpo(
      c,
      z.object({
        nome: esquemaHabilidade.shape.nome,
        titulo: z.string().trim().min(1).max(120).optional(),
        descricao: z.string().trim().max(300).default(''),
      }),
    )
    if (db.habilidadePorNome(ws.id, b.nome, true))
      throw new ErroPedido(409, 'The skill /{name} already exists.', { name: b.nome })
    const h = db.aprovaGravacao(g.id, {
      nome: b.nome,
      titulo: redige(b.titulo ?? g.titulo),
      descricao: redige(b.descricao),
      instrucao: instrucaoDosPassos(g.passos),
    })
    db.registra({
      workspaceId: ws.id,
      tipo: 'gravacao.aprovada',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: `Aprovou a gravação como habilidade proposta /${b.nome}`,
      dados: { habilidadeId: h?.id },
    })
    if (h) avisa(ws.id, { tipo: 'habilidade', habilidade: h })
    return c.json(h, 201)
  })

  w.delete('/gravacoes/:id', (c) => {
    soLocal()
    const ws = c.get('workspace')
    const g = gravacaoDaPessoa(c, c.req.param('id'))
    db.apagaGravacao(g.id)
    db.registra({
      workspaceId: ws.id,
      tipo: 'gravacao.descartada',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: 'Descartou uma gravação',
      dados: { gravacaoId: g.id },
    })
    return c.json({ ok: true })
  })
}
