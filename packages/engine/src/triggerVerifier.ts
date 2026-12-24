import type { Db } from '@broto/db'
import { type Agent, appKey, type CheckRequest, type Id, officialApp } from '@broto/types'
import { engineAccess } from './scope'
import type { Context } from './tools/common'

export const MAX_REQUESTS_BY_PR = 3

const ACTIVE: ('queued' | 'running' | 'waiting')[] = ['queued', 'running', 'waiting']

export function writeInGithub(db: Db, agent: Pick<Agent, 'workspaceId' | 'acessos'>) {
  return db
    .connections(agent.workspaceId)
    .some(
      (c) =>
        c.estado === 'connected' &&
        officialApp(c) &&
        (c.app === 'github' || c.autenticacao === 'github-app') &&
        agent.acessos[appKey(c.id)] === 'escrever',
    )
}

export interface Candidates {
  agentes: Agent[]
  autores: Set<string>
  principalId: Id | null
  github: (a: Agent) => boolean
  fila: (agentId: Id) => number
}

export function chooseVerifier({ agentes, autores, principalId, github, fila }: Candidates): Agent | null {
  const eligible = agentes.filter(
    (a) =>
      !a.arquivado &&
      !a.pausado &&
      !autores.has(a.id) &&
      engineAccess(a, 'comandos', principalId) === 'escrever' &&
      github(a),
  )
  return (
    eligible
      .map((a) => ({ a, n: fila(a.id) }))
      .sort((x, y) => x.n - y.n || x.a.criadoEm - y.a.criadoEm || x.a.id.localeCompare(y.a.id))[0]?.a ?? null
  )
}

export interface PrForVerify {
  repositorio: string
  numero: number
  ramo: string
  patchId: string
  autores: Set<string>
}

const instructions = (pr: PrForVerify) =>
  [
    `You were chosen by broto to verify PR ${pr.numero} of ${pr.repositorio} (branch ${pr.ramo || 'of the PR'}) as an independent verifier. You did not write this code.`,
    `1. preparar_copia with repositorio https://github.com/${pr.repositorio}, a branch of your own (such as verifica/pr-${pr.numero}) and base origin/${pr.ramo || '<PR branch>'}.`,
    '2. Read the whole diff (git diff origin/<main>...HEAD) before the PR description and distrust it.',
    '3. Prove the behavior: run the test, open the screen, and note what you saw.',
    `4. verificar_pr with the copy folder, the number ${pr.numero}, the verdict (approve or reject), the reason, the diff audit and the proof.`,
    '5. remover_copia at the end. Do not touch the code or push commits: whoever verifies only gives the verdict.',
  ].join('\n')

const STOPPED_REASON: Record<string, string> = {
  no_candidate:
    'nobody on the team can verify (an agent with terminal and GitHub that did not write the PR is missing)',
  exhausted: `${MAX_REQUESTS_BY_PR} verification requests were already made on this PR`,
  no_verdict: 'the chosen verifier finished without giving a verdict',
}

function requestText(db: Db, p: CheckRequest): string {
  if (p.estado === 'requested') {
    const who = p.verificadorId ? (db.agent(p.verificadorId)?.nome ?? 'a colleague') : 'a colleague'
    const t = p.tarefaId ? db.task(p.tarefaId) : null
    const walking =
      !!t && db.runs(p.workspaceId, { estados: [...ACTIVE], limite: 500 }).some((e) => e.tarefaId === t.id)
    if (walking || !t)
      return `I already asked ${who} to verify this content${t ? ` (task #${t.numero})` : ''}. Do not ask again: you come back here when the verdict arrives. End your turn.`
    db.requestMarkWithoutVerdict(p.id)
    return `broto does not ask again for the same content: ${STOPPED_REASON.no_verdict}. I notified the person in the inbox. Leave the PR ready and end your turn.`
  }
  if (p.estado === 'answered')
    return 'The verdict requested for this content expired or stopped counting, and broto does not ask again for the same content. Leave the PR ready and call the person.'
  return `This content is waiting for the person: ${STOPPED_REASON[p.estado] ?? p.estado}. They were already notified in the inbox. Leave the PR ready and end your turn.`
}

export function triggerVerifier(ctx: Context, pr: PrForVerify): string {
  const db = ctx.db
  const ws = ctx.agente.workspaceId
  const already = db.checkRequest(ws, pr.repositorio, pr.patchId)
  if (already) return requestText(db, already)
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
  const register = (summary: string, data: Record<string, unknown>) =>
    db.register({
      workspaceId: ws,
      tipo: 'verificador.pedido',
      atorTipo: 'system',
      atorId: null,
      resumo: summary,
      dados: {
        repositorio: pr.repositorio,
        numero: pr.numero,
        patchId: pr.patchId,
        autorId: ctx.agente.id,
        ...data,
      },
    })
  const stopped = (state: 'no_candidate' | 'exhausted') => {
    const p = db.createCheckRequest({ ...base, verificadorId: null, estado: state })
    if (!p) return requestText(db, db.checkRequest(ws, pr.repositorio, pr.patchId) as CheckRequest)
    register(`PR ${pr.numero} of ${pr.repositorio} is left without a verifier: ${STOPPED_REASON[state]}`, {
      estado: state,
    })
    return requestText(db, p)
  }
  if (db.prRequests(ws, pr.repositorio, pr.numero).length >= MAX_REQUESTS_BY_PR) return stopped('exhausted')
  const active = db.runs(ws, { estados: [...ACTIVE], limite: 500 })
  const chosen = chooseVerifier({
    agentes: db.agents(ws),
    autores: new Set([...pr.autores, ctx.agente.id]),
    principalId: db.workspace(ws)?.ajustes.principalId ?? null,
    github: (a) => writeInGithub(db, a),
    fila: (id) => active.filter((e) => e.agenteId === id).length,
  })
  if (!chosen) return stopped('no_candidate')
  const p = db.createCheckRequest({ ...base, verificadorId: chosen.id, estado: 'requested' })
  if (!p) return requestText(db, db.checkRequest(ws, pr.repositorio, pr.patchId) as CheckRequest)
  const t = db.createTask({
    workspaceId: ws,
    titulo: `Verify PR ${pr.numero} of ${pr.repositorio}`,
    descricao: instructions(pr),
    agenteId: chosen.id,
    estado: 'doing',
  })
  db.enableTaskARequest(p.id, t.id)
  const x = db.createRun({
    workspaceId: ws,
    agenteId: chosen.id,
    tarefaId: t.id,
    pessoaId: base.pessoaId,
    titulo: t.titulo,
    pedido: `Task #${t.numero}: ${t.titulo}\n\n${instructions(pr)}`,
  })
  register(`${chosen.nome} will verify PR ${pr.numero} of ${pr.repositorio}`, {
    estado: 'requested',
    verificadorId: chosen.id,
    tarefaId: t.id,
  })
  ctx.avisa({ tipo: 'tarefa', tarefa: t })
  ctx.enfileira(x)
  return `I asked ${chosen.nome}, who did not write this code, to verify the PR (task #${t.numero}). Do not ask again or merge by another path: you come back here when the verdict arrives. End your turn.`
}

export function rollbackOnAuthor(
  ctx: Context,
  v: { repositorio: string; patchId: string; numero: number; aprovado: boolean; motivo: string },
) {
  const p = ctx.db.replyCheckRequest(ctx.agente.workspaceId, v.repositorio, v.patchId)
  if (!p || p.autorId === ctx.agente.id) return
  const author = ctx.db.agent(p.autorId)
  if (!author || author.arquivado) return
  const x = ctx.db.createRun({
    workspaceId: p.workspaceId,
    agenteId: author.id,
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
