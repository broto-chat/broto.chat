import { HousekeepingTable } from '@broto/db/housekeeping'
import { HOUSEKEEPING_GROUP, housekeepingOptions, responseDecision, screenLanguage } from '@broto/types'
import { applyDecision } from '../engineHousekeeping'
import type { Context, Tool } from './common'

const txt = (v: unknown) => (typeof v === 'string' ? v : '')

function findingCard(ctx: Context, question: string) {
  const options = (['en', 'pt-BR'] as const).map((l) =>
    JSON.stringify(housekeepingOptions(l).map((o) => o.texto)),
  )
  return ctx.db
    .runApprovals(ctx.execucao.id)
    .filter(
      (app) =>
        app.ferramenta === 'perguntar' &&
        app.estado === 'approved' &&
        Boolean(app.resposta) &&
        txt(app.argumentos.pergunta).trim() === question &&
        options.includes(JSON.stringify(app.argumentos.opcoes)),
    )
    .at(-1)
}

export const HOUSEKEEPING_ORDER = 15

export const housekeepingTools: Tool[] = [
  {
    nome: 'decidir_zeladoria',
    grupo: HOUSEKEEPING_GROUP,
    nivel: 'escrever',
    categoria: 'agentes',
    descricao:
      "Applies the person's decision on a housekeeping finding (keep going, discontinue or leave for later). " +
      'Only after asking with the text and the options the request gave: the decision comes from their answer on the card.',
    parametros: {
      type: 'object',
      properties: { achado: { type: 'string', description: 'the finding id, as it came in the request' } },
      required: ['achado'],
    },
    risco: () => 'low',
    titulo: (_, t) => t('titulo.zeladoria.aplicar'),
    async executa(ctx, a) {
      const ws = ctx.db.workspace(ctx.agente.workspaceId)
      if (!ws || ctx.agente.id !== ws.ajustes.zeladoria?.agenteId)
        throw new Error('only the team housekeeper applies housekeeping decisions')
      const finding = new HousekeepingTable(ctx.db).finding(txt(a.achado).trim())
      if (!finding || finding.workspaceId !== ws.id) throw new Error('I did not find that finding')
      if (finding.estado !== 'asked' || finding.decisao || !finding.pergunta)
        return 'That finding is not waiting for a decision now (it was already decided or changed). Nothing changed.'
      const card = findingCard(ctx, finding.pergunta)
      if (!card?.resposta)
        throw new Error(
          `no answer yet: ask with perguntar, question "${finding.pergunta}", options ${JSON.stringify(
            housekeepingOptions(screenLanguage(ctx.db.person(ctx.agente.responsavelId ?? '')?.idioma)).map(
              (o) => o.texto,
            ),
          )} and another one set to false`,
        )
      const decision = responseDecision(card.resposta)
      if (!decision)
        return `The person answered "${card.resposta}", which is not one of the options. Nothing changed; say so in the conversation.`
      return applyDecision({ db: ctx.db, recebe: (d) => ctx.recebe?.(d) }, finding, decision, {
        pessoaId: card.decididaPor,
        agenteId: ctx.agente.id,
      })
    },
  },
]
