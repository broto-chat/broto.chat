import { DELEGACAO_ABERTA } from '@broto/tipos'
import { agora, avisa, delegacoes, ErroPedido, esperasDelegacao, execucoes, ws } from '../estado'
import { exige, type Pedido, para, type Resposta } from '../servidor'

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3, r4] = p.partes
  const m = p.metodo
  switch (r2) {
    case 'execucoes': {
      if (!r3) {
        const estados = p.busca.get('estados')?.split(',').filter(Boolean)
        return [
          200,
          execucoes
            .filter((e) => !estados || estados.includes(e.estado))
            .sort((x, y) => y.criadoEm - x.criadoEm)
            .slice(0, 100),
        ]
      }
      const e = exige(execucoes.find((x) => x.id === r3))
      if (r4 === 'parar') return [200, para(e)]
      if (r4 === 'detalhe') {
        const evento = {
          id: `ev-${e.id}`,
          workspaceId: ws.id,
          agenteId: e.agenteId,
          tipo: e.rotinaId ? 'rotina' : e.tarefaId ? 'tarefa' : 'mensagem',
          chave: null,
          conversaId: e.conversaId,
          threadId: e.threadId,
          pessoaId: e.pessoaId,
          tarefaId: e.tarefaId,
          rotinaId: e.rotinaId,
          texto: e.pedido,
          titulo: e.titulo,
          estado: 'feito',
          execucaoId: e.id,
          prontoEm: e.criadoEm,
          criadoEm: e.criadoEm,
        }
        return [
          200,
          {
            execucao: e,
            eventos: e.delegacaoId ? [] : [evento],
            efeitos: [],
            delegacoes: delegacoes.filter((d) => d.origemExecucaoId === e.id),
            origem: e.delegacaoId ? (delegacoes.find((d) => d.id === e.delegacaoId) ?? null) : null,
          },
        ]
      }
      break
    }

    case 'delegacoes': {
      if (!r3) {
        const abertas = p.busca.get('abertas') === '1'
        return [200, delegacoes.filter((d) => !abertas || DELEGACAO_ABERTA.includes(d.estado))]
      }
      const d = exige(delegacoes.find((x) => x.id === r3))
      if (r4 === 'cancelar' && m === 'POST') {
        if (!DELEGACAO_ABERTA.includes(d.estado))
          throw new ErroPedido(409, 'This request has already finished.')
        const x = execucoes.find((y) => y.id === d.execucaoId)
        if (x) para(x)
        if (DELEGACAO_ABERTA.includes(d.estado)) {
          Object.assign(d, { estado: 'cancelada', erro: 'cancelled by a person', atualizadoEm: agora() })
          avisa({ tipo: 'delegacao', delegacao: d })
          esperasDelegacao.get(d.id)?.(d)
        }
        return [200, d]
      }
      return [200, d]
    }
  }
  return undefined
}
