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
        c.estado === 'connected' &&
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
    `You were chosen by broto to verify PR ${pr.numero} of ${pr.repositorio} (branch ${pr.ramo || 'of the PR'}) as an independent verifier. You did not write this code.`,
    `1. preparar_copia with repositorio https://github.com/${pr.repositorio}, a branch of your own (such as verifica/pr-${pr.numero}) and base origin/${pr.ramo || '<PR branch>'}.`,
    '2. Read the whole diff (git diff origin/<main>...HEAD) before the PR description and distrust it.',
    '3. Prove the behavior: run the test, open the screen, and note what you saw.',
    `4. verificar_pr with the copy folder, the number ${pr.numero}, the verdict (aprova or reprova), the reason, the diff audit and the proof.`,
    '5. remover_copia at the end. Do not touch the code or push commits: whoever verifies only gives the verdict.',
  ].join('\n')

const MOTIVO_PARADO: Record<string, string> = {
  no_candidate:
    'nobody on the team can verify (an agent with terminal and GitHub that did not write the PR is missing)',
  exhausted: `${MAX_PEDIDOS_POR_PR} verification requests were already made on this PR`,
  no_verdict: 'the chosen verifier finished without giving a verdict',
}

function textoDoPedido(db: Banco, p: PedidoVerificacao): string {
  if (p.estado === 'requested') {
    const quem = p.verificadorId ? (db.agente(p.verificadorId)?.nome ?? 'a colleague') : 'a colleague'
    const t = p.tarefaId ? db.tarefa(p.tarefaId) : null
    const andando =
      !!t &&
      db.execucoes(p.workspaceId, { estados: [...ATIVOS], limite: 500 }).some((e) => e.tarefaId === t.id)
    if (andando || !t)
      return `I already asked ${quem} to verify this content${t ? ` (task #${t.numero})` : ''}. Do not ask again: you come back here when the verdict arrives. End your turn.`
    db.marcaPedidoSemVeredito(p.id)
    return `broto does not ask again for the same content: ${MOTIVO_PARADO.no_verdict}. I notified the person in the inbox. Leave the PR ready and end your turn.`
  }
  if (p.estado === 'answered')
    return 'The verdict requested for this content expired or stopped counting, and broto does not ask again for the same content. Leave the PR ready and call the person.'
  return `This content is waiting for the person: ${MOTIVO_PARADO[p.estado] ?? p.estado}. They were already notified in the inbox. Leave the PR ready and end your turn.`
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
  const parado = (estado: 'no_candidate' | 'exhausted') => {
    const p = db.criaPedidoVerificacao({ ...base, verificadorId: null, estado })
    if (!p)
      return textoDoPedido(db, db.pedidoVerificacao(ws, pr.repositorio, pr.patchId) as PedidoVerificacao)
    registra(`PR ${pr.numero} of ${pr.repositorio} is left without a verifier: ${MOTIVO_PARADO[estado]}`, {
      estado,
    })
    return textoDoPedido(db, p)
  }
  if (db.pedidosDoPr(ws, pr.repositorio, pr.numero).length >= MAX_PEDIDOS_POR_PR) return parado('exhausted')
  const ativos = db.execucoes(ws, { estados: [...ATIVOS], limite: 500 })
  const escolhido = escolheVerificador({
    agentes: db.agentes(ws),
    autores: new Set([...pr.autores, ctx.agente.id]),
    principalId: db.workspace(ws)?.ajustes.principalId ?? null,
    github: (a) => escreveNoGithub(db, a),
    fila: (id) => ativos.filter((e) => e.agenteId === id).length,
  })
  if (!escolhido) return parado('no_candidate')
  const p = db.criaPedidoVerificacao({ ...base, verificadorId: escolhido.id, estado: 'requested' })
  if (!p) return textoDoPedido(db, db.pedidoVerificacao(ws, pr.repositorio, pr.patchId) as PedidoVerificacao)
  const t = db.criaTarefa({
    workspaceId: ws,
    titulo: `Verify PR ${pr.numero} of ${pr.repositorio}`,
    descricao: instrucoes(pr),
    agenteId: escolhido.id,
    estado: 'doing',
  })
  db.ligaPedidoATarefa(p.id, t.id)
  const x = db.criaExecucao({
    workspaceId: ws,
    agenteId: escolhido.id,
    tarefaId: t.id,
    pessoaId: base.pessoaId,
    titulo: t.titulo,
    pedido: `Task #${t.numero}: ${t.titulo}\n\n${instrucoes(pr)}`,
  })
  registra(`${escolhido.nome} will verify PR ${pr.numero} of ${pr.repositorio}`, {
    estado: 'requested',
    verificadorId: escolhido.id,
    tarefaId: t.id,
  })
  ctx.avisa({ tipo: 'tarefa', tarefa: t })
  ctx.enfileira(x)
  return `I asked ${escolhido.nome}, who did not write this code, to verify the PR (task #${t.numero}). Do not ask again or merge by another path: you come back here when the verdict arrives. End your turn.`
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
    titulo: `Verdict on PR ${v.numero}`,
    pedido: v.aprovado
      ? `${ctx.agente.nome} verified PR ${v.numero} of ${v.repositorio} and approved it: ${v.motivo}. Try to merge again.`
      : `${ctx.agente.nome} verified PR ${v.numero} of ${v.repositorio} and rejected it: ${v.motivo}. Fix the cause; the new content needs another verification.`,
  })
  ctx.enfileira(x)
}
