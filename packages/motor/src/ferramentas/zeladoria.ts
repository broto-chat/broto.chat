import { TabelaZeladoria } from '@broto/db/zeladoria'
import { decisaoDaResposta, GRUPO_ZELADORIA, OPCOES_ZELADORIA } from '@broto/tipos'
import { aplicaDecisao } from '../zeladoriaMotor'
import type { Contexto, Ferramenta } from './comum'

const txt = (v: unknown) => (typeof v === 'string' ? v : '')

function cartaoDoAchado(ctx: Contexto, pergunta: string) {
  const opcoes = JSON.stringify(OPCOES_ZELADORIA.map((o) => o.texto))
  return ctx.db
    .aprovacoesDaExecucao(ctx.execucao.id)
    .filter(
      (ap) =>
        ap.ferramenta === 'perguntar' &&
        ap.estado === 'aprovada' &&
        Boolean(ap.resposta) &&
        txt(ap.argumentos.pergunta).trim() === pergunta &&
        JSON.stringify(ap.argumentos.opcoes) === opcoes,
    )
    .at(-1)
}

export const ORDEM = 15

export const ferramentas: Ferramenta[] = [
  {
    nome: 'decidir_zeladoria',
    grupo: GRUPO_ZELADORIA,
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
    risco: () => 'baixo',
    titulo: () => 'Apply the housekeeping decision',
    async executa(ctx, a) {
      const ws = ctx.db.workspace(ctx.agente.workspaceId)
      if (!ws || ctx.agente.id !== ws.ajustes.zeladoria?.agenteId)
        throw new Error('only the team housekeeper applies housekeeping decisions')
      const achado = new TabelaZeladoria(ctx.db).achado(txt(a.achado).trim())
      if (!achado || achado.workspaceId !== ws.id) throw new Error('I did not find that finding')
      if (achado.estado !== 'perguntado' || achado.decisao || !achado.pergunta)
        return 'That finding is not waiting for a decision now (it was already decided or changed). Nothing changed.'
      const cartao = cartaoDoAchado(ctx, achado.pergunta)
      if (!cartao?.resposta)
        throw new Error(
          `no answer yet: ask with perguntar, question "${achado.pergunta}", options ${JSON.stringify(
            OPCOES_ZELADORIA.map((o) => o.texto),
          )} and another one set to false`,
        )
      const decisao = decisaoDaResposta(cartao.resposta)
      if (!decisao)
        return `The person answered "${cartao.resposta}", which is not one of the options. Nothing changed; say so in the conversation.`
      return aplicaDecisao({ db: ctx.db, recebe: (d) => ctx.recebe?.(d) }, achado, decisao, {
        pessoaId: cartao.decididaPor,
        agenteId: ctx.agente.id,
      })
    },
  },
]
