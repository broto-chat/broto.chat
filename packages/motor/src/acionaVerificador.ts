import type { Banco } from '@broto/db'
import { type Agente, appOficial, chaveApp, type Id, type PedidoVerificacao } from '@broto/tipos'
import { acessoNoMotor } from './escopo'
import type { Contexto } from './ferramentas/comum'

export const MAX_PEDIDOS_POR_PR = 3

const ATIVOS: ('na_fila' | 'rodando' | 'esperando')[] = ['na_fila', 'rodando', 'esperando']

export function escreveNoGithub(db: Banco, agente: Pick<Agente, 'workspaceId' | 'acessos'>) {
  return db
    .conexoes(agente.workspaceId)
    .some(
      (c) =>
        c.estado === 'ligada' &&
        appOficial(c) &&
        (c.app === 'github' || c.autenticacao === 'github-app') &&
        agente.acessos[chaveApp(c.id)] === 'escrever',
    )
}

export interface Candidatos {
  agentes: Agente[]
  autores: Set<string>
  principalId: Id | null
  github: (a: Agente) => boolean
  fila: (agenteId: Id) => number
}

export function escolheVerificador({
  agentes,
  autores,
  principalId,
  github,
  fila,
}: Candidatos): Agente | null {
  const elegiveis = agentes.filter(
    (a) =>
      !a.arquivado &&
      !a.pausado &&
      !autores.has(a.id) &&
      acessoNoMotor(a, 'comandos', principalId) === 'escrever' &&
      github(a),
  )
  return (
    elegiveis
      .map((a) => ({ a, n: fila(a.id) }))
      .sort((x, y) => x.n - y.n || x.a.criadoEm - y.a.criadoEm || x.a.id.localeCompare(y.a.id))[0]?.a ?? null
  )
}

export interface PrParaVerificar {
  repositorio: string
  numero: number
  ramo: string
  patchId: string
  autores: Set<string>
}

const instrucoes = (pr: PrParaVerificar) =>
  [
    `Você foi escolhido pelo broto para verificar o PR ${pr.numero} de ${pr.repositorio} (ramo ${pr.ramo || 'do PR'}) como verificador independente. Você não escreveu este código.`,
    `1. preparar_copia com repositorio https://github.com/${pr.repositorio}, um ramo seu (como verifica/pr-${pr.numero}) e base origin/${pr.ramo || '<ramo do PR>'}.`,
    '2. Leia o diff inteiro (git diff origin/<principal>...HEAD) antes da descrição do PR e desconfie dela.',
    '3. Prove o comportamento: rode o teste, abra a tela, e anote o que viu.',
    `4. verificar_pr com a pasta da cópia, o número ${pr.numero}, o veredito (aprova ou reprova), o motivo, a auditoria do diff e a prova.`,
    '5. remover_copia no fim. Não mexa no código nem empurre commits: quem verifica só dá o veredito.',
  ].join('\n')

const MOTIVO_PARADO: Record<string, string> = {
  sem_candidato:
    'ninguém do time pode verificar (falta um agente com terminal e GitHub que não tenha escrito o PR)',
  esgotado: `já foram ${MAX_PEDIDOS_POR_PR} pedidos de verificação neste PR`,
  sem_veredito: 'o verificador escolhido terminou sem dar o veredito',
}

function textoDoPedido(db: Banco, p: PedidoVerificacao): string {
  if (p.estado === 'pedido') {
    const quem = p.verificadorId ? (db.agente(p.verificadorId)?.nome ?? 'um colega') : 'um colega'
    const t = p.tarefaId ? db.tarefa(p.tarefaId) : null
    const andando =
      !!t &&
      db.execucoes(p.workspaceId, { estados: [...ATIVOS], limite: 500 }).some((e) => e.tarefaId === t.id)
    if (andando || !t)
      return `Já pedi a ${quem} a verificação deste conteúdo${t ? ` (tarefa #${t.numero})` : ''}. Não peça de novo: você volta aqui quando o veredito chegar. Encerre a sua vez.`
    db.marcaPedidoSemVeredito(p.id)
    return `O broto não pede de novo para o mesmo conteúdo: ${MOTIVO_PARADO.sem_veredito}. Avisei a pessoa na caixa de entrada. Deixe o PR pronto e encerre a sua vez.`
  }
  if (p.estado === 'respondido')
    return 'O veredito pedido para este conteúdo venceu ou deixou de contar, e o broto não pede de novo para o mesmo conteúdo. Deixe o PR pronto e chame a pessoa.'
  return `Este conteúdo espera a pessoa: ${MOTIVO_PARADO[p.estado] ?? p.estado}. Ela já foi avisada na caixa de entrada. Deixe o PR pronto e encerre a sua vez.`
}

export function acionaVerificador(ctx: Contexto, pr: PrParaVerificar): string {
  const db = ctx.db
  const ws = ctx.agente.workspaceId
  const ja = db.pedidoVerificacao(ws, pr.repositorio, pr.patchId)
  if (ja) return textoDoPedido(db, ja)
  const base = {
    workspaceId: ws,
    repositorio: pr.repositorio,
    numero: pr.numero,
    ramo: pr.ramo,
    patchId: pr.patchId,
    autorId: ctx.agente.id,
    pessoaId: ctx.execucao.pessoaId ?? null,
    origemConversaId: ctx.execucao.conversaId ?? null,
    origemTarefaId: ctx.execucao.tarefaId ?? null,
  }
  const registra = (resumo: string, dados: Record<string, unknown>) =>
    db.registra({
      workspaceId: ws,
      tipo: 'verificador.pedido',
      atorTipo: 'sistema',
      atorId: null,
      resumo,
      dados: {
        repositorio: pr.repositorio,
        numero: pr.numero,
        patchId: pr.patchId,
        autorId: ctx.agente.id,
        ...dados,
      },
    })
  const parado = (estado: 'sem_candidato' | 'esgotado') => {
    const p = db.criaPedidoVerificacao({ ...base, verificadorId: null, estado })
    if (!p)
      return textoDoPedido(db, db.pedidoVerificacao(ws, pr.repositorio, pr.patchId) as PedidoVerificacao)
    registra(`O PR ${pr.numero} de ${pr.repositorio} ficou sem verificador: ${MOTIVO_PARADO[estado]}`, {
      estado,
    })
    return textoDoPedido(db, p)
  }
  if (db.pedidosDoPr(ws, pr.repositorio, pr.numero).length >= MAX_PEDIDOS_POR_PR) return parado('esgotado')
  const ativos = db.execucoes(ws, { estados: [...ATIVOS], limite: 500 })
  const escolhido = escolheVerificador({
    agentes: db.agentes(ws),
    autores: new Set([...pr.autores, ctx.agente.id]),
    principalId: db.workspace(ws)?.ajustes.principalId ?? null,
    github: (a) => escreveNoGithub(db, a),
    fila: (id) => ativos.filter((e) => e.agenteId === id).length,
  })
  if (!escolhido) return parado('sem_candidato')
  const p = db.criaPedidoVerificacao({ ...base, verificadorId: escolhido.id, estado: 'pedido' })
  if (!p) return textoDoPedido(db, db.pedidoVerificacao(ws, pr.repositorio, pr.patchId) as PedidoVerificacao)
  const t = db.criaTarefa({
    workspaceId: ws,
    titulo: `Verificar o PR ${pr.numero} de ${pr.repositorio}`,
    descricao: instrucoes(pr),
    agenteId: escolhido.id,
    estado: 'fazendo',
  })
  db.ligaPedidoATarefa(p.id, t.id)
  const x = db.criaExecucao({
    workspaceId: ws,
    agenteId: escolhido.id,
    tarefaId: t.id,
    pessoaId: base.pessoaId,
    titulo: t.titulo,
    pedido: `Tarefa #${t.numero}: ${t.titulo}\n\n${instrucoes(pr)}`,
  })
  registra(`${escolhido.nome} vai verificar o PR ${pr.numero} de ${pr.repositorio}`, {
    estado: 'pedido',
    verificadorId: escolhido.id,
    tarefaId: t.id,
  })
  ctx.avisa({ tipo: 'tarefa', tarefa: t })
  ctx.enfileira(x)
  return `Pedi a ${escolhido.nome}, que não escreveu este código, para verificar o PR (tarefa #${t.numero}). Não peça de novo nem junte por outro caminho: você volta aqui quando o veredito chegar. Encerre a sua vez.`
}

export function voltaAoAutor(
  ctx: Contexto,
  v: { repositorio: string; patchId: string; numero: number; aprovado: boolean; motivo: string },
) {
  const p = ctx.db.respondePedidoVerificacao(ctx.agente.workspaceId, v.repositorio, v.patchId)
  if (!p || p.autorId === ctx.agente.id) return
  const autor = ctx.db.agente(p.autorId)
  if (!autor || autor.arquivado) return
  const x = ctx.db.criaExecucao({
    workspaceId: p.workspaceId,
    agenteId: autor.id,
    conversaId: p.origemConversaId,
    tarefaId: p.origemTarefaId,
    pessoaId: p.pessoaId,
    titulo: `Veredito do PR ${v.numero}`,
    pedido: v.aprovado
      ? `${ctx.agente.nome} verificou o PR ${v.numero} de ${v.repositorio} e aprovou: ${v.motivo}. Tente juntar de novo.`
      : `${ctx.agente.nome} verificou o PR ${v.numero} de ${v.repositorio} e reprovou: ${v.motivo}. Corrija a causa; o conteúdo novo pede outra verificação.`,
  })
  ctx.enfileira(x)
}
