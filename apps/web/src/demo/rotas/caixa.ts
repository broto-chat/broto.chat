import { montaCaixa } from '@broto/tipos'
import { comDescricao } from '../criadores'
import {
  agentes,
  agora,
  aprovacoes,
  caixaEstado,
  conversas,
  DIA,
  entregas,
  eu,
  execucoes,
  mensagens,
  paginas,
  pedidosDeExemplo,
  pessoas,
  rotinas,
  tarefas,
} from '../estado'
import type { Pedido, Resposta } from '../servidor'

function resumoDeExemplo() {
  const vazio = { mostrar: false, fora: 0, grupos: { esperando: [], falhou: [], feito: [] }, total: 0 }
  if (typeof location === 'undefined' || new URLSearchParams(location.search).get('resumo') !== '1')
    return vazio
  const h = 3_600_000
  const it = (n: number, tipo: string, titulo: string, autor: string, horas: number) => ({
    chave: `exemplo-resumo-${n}`,
    tipo,
    titulo,
    autor,
    em: agora() - horas * h,
  })
  const grupos = {
    esperando: [
      it(1, 'aprovacao', 'Chamar api.nimbo.dev/v1/planos', 'Ana', 1),
      it(2, 'mencao', 'Davi mencionou você em #produto', 'Davi', 2),
    ],
    falhou: [it(3, 'falha', 'A rotina de backup não terminou', 'Téo', 3)],
    feito: [
      it(4, 'entrega', 'Resumo da semana pronto', 'Ana', 1),
      it(5, 'entrega', 'Planilha de custos atualizada', 'Davi', 2),
      it(6, 'wiki', 'Página "Como lançar" revisada', 'Davi', 3),
      it(7, 'entrega', 'Capturas da tela de login', 'Téo', 4),
      it(8, 'entrega', 'Notas da reunião com a Bia', 'Ana', 5),
    ],
  }
  return { mostrar: true, fora: 6 * h, grupos, total: 8 }
}

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'resumo':
      return [200, m === 'GET' ? resumoDeExemplo() : { ok: true }]

    case 'caixa': {
      if (r3 === 'vista' && m === 'POST') caixaEstado.vistaEm = agora()
      if (r3 === 'arquiva' && m === 'POST')
        caixaEstado.arquivadas = [...new Set([...caixaEstado.arquivadas, ...((b.chaves as string[]) ?? [])])]
      const desde = agora() - 14 * DIA
      const itens = montaCaixa({
        pessoa: eu,
        agentes,
        conversas,
        pessoas,
        aprovacoes,
        mensagens: mensagens.filter((x) => x.criadoEm >= desde && x.texto.includes('@')),
        perguntas: mensagens.filter(
          (x) =>
            x.autorTipo === 'agente' &&
            x.partes.some((p) => p.tipo === 'escolhas' && !p.resposta) &&
            !mensagens.some(
              (y) =>
                y.conversaId === x.conversaId &&
                (y.threadId ?? null) === (x.threadId ?? null) &&
                y.autorTipo === 'pessoa' &&
                y.criadoEm > x.criadoEm,
            ),
        ),
        enquetes: mensagens.filter((x) => x.partes.some((p) => p.tipo === 'enquete' && !p.fechada)),
        threads: mensagens.filter(
          (x) =>
            x.threadId &&
            mensagens.some(
              (y) =>
                y.autorTipo === 'pessoa' &&
                y.autorId === eu.id &&
                (y.id === x.threadId || y.threadId === x.threadId),
            ),
        ),
        execucoes,
        entregas,
        tarefas,
        paginas,
        verificacoesParadas: pedidosDeExemplo,
        desde,
      }).filter((i) => i.pendente || !caixaEstado.arquivadas.includes(i.chave))
      return [200, { itens, vistaEm: caixaEstado.vistaEm }]
    }

    case 'inicio': {
      const inicioDoDia = new Date().setHours(0, 0, 0, 0)
      return [
        200,
        {
          aprovacoes: aprovacoes.filter((a) => a.estado === 'pendente'),
          ativas: execucoes.filter((e) => ['rodando', 'na_fila', 'esperando'].includes(e.estado)),
          entregas: entregas.slice(0, 6),
          rotinas: rotinas
            .filter(
              (r) =>
                (r.proximaEm && r.proximaEm < inicioDoDia + DIA) || (r.ultimaEm && r.ultimaEm >= inicioDoDia),
            )
            .map(comDescricao),
        },
      ]
    }
  }
  return undefined
}
