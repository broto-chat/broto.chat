import type { Db } from '@broto/db'
import { englishVocabulary, type Id, type TaskProof } from '@broto/types'
import { quotes } from '@broto/types/contract'
import { noteAuthor, prAuthors, verdictQuery } from './prAuthorship'
import { checks, type ProjectContractRun, remoteRepository, verifyProject } from './projectContract'
import { readRemote } from './remoteGithub'
import type { Context, Tool } from './tools/common'
import { type PrForVerify, rollbackOnAuthor } from './triggerVerifier'

export const LEVEL_WITH_VERIFIER = 2
export const VERIFIER_PROOF = 'Independent PR verification'
export const PROVA_DO_CONTRATO = 'O contrato do projeto passou'
export const PROVAS_DO_BROTO = new Set([PROVA_DO_CONTRATO, VERIFIER_PROOF])

export interface DepsVerifyPr {
  rodaNoAgente: (ctx: Context, command: string, op?: { segundos?: number }) => ReturnType<ProjectContractRun>
  guardaProva: (ctx: Context, proof: Omit<TaskProof, 'id' | 'em'>) => unknown
}

const text = (v: unknown) => (typeof v === 'string' ? v : '')
const str = (description: string) => ({ type: 'string', description })
const obj = (props: Record<string, unknown>, required: string[] = []) => ({
  type: 'object',
  properties: props,
  required: required,
})

export function naoConferido(
  agentId: string,
  root: string,
  repository: string,
  pr: { sha: string; patchId: string | null },
): string | null {
  if (checks.passedInCommit(agentId, root, pr.sha)) return null
  if (pr.patchId && checks.passedInPatch(agentId, repository, pr.patchId)) return null
  return `The PR was not merged: broto did not see verificar_projeto pass on what GitHub has in the PR. It did not pass on the commit GitHub has in the PR (${pr.sha.slice(0, 7)}) nor on a commit with the same content. Push, run verificar_projeto in the folder and try again.`
}

export interface MergeRequest {
  db: Db
  workspaceId: Id
  repositorio: string
  ramo: string
  nivel: number
  agente: string
  chamar: string
  pr: { patchId: string | null; ramo: string; numero: number }
}

export interface MissingVerdict {
  texto: string
  motivo: string
  aciona: PrForVerify | null
}

const only = (text: string): MissingVerdict => ({ texto: text, motivo: text, aciona: null })

export function faltaVeredito({
  db,
  workspaceId,
  repositorio,
  ramo,
  nivel,
  agente,
  chamar,
  pr,
}: MergeRequest): MissingVerdict | null {
  if (nivel < LEVEL_WITH_VERIFIER) return null
  const request = `Ask a colleague who did not write this code: they prepare a copy of the PR branch (preparar_copia with base origin/${pr.ramo || ramo || '<PR branch>'}) and run verificar_pr with number ${pr.numero}. The verdict is valid for this content: a clean rebase keeps it, a content change needs another.`
  if (!pr.patchId)
    return only(
      `The PR was not merged: broto could not read the PR diff on GitHub to check the verifier's verdict. ${chamar}`,
    )
  noteAuthor(db, 'asked_to_merge', {
    workspaceId,
    repositorio,
    agenteId: agente,
    ramo: pr.ramo || ramo,
    patchId: pr.patchId,
    numero: pr.numero,
  })
  const authors = prAuthors(db, repositorio, [pr.ramo, ramo], pr.patchId)
  authors.add(agente)
  const c = verdictQuery(db, workspaceId, repositorio, pr.patchId, authors)
  if (c.ok) return null
  if (c.falta === 'reprovado')
    return only(
      `The PR was not merged: ${c.veredito?.verificador ?? 'the verifier'} rejected this content: ${c.veredito?.motivo ?? ''}. Fix the cause and ask for another verification. ${chamar}`,
    )
  const reason =
    c.falta === 'autor'
      ? `The PR was not merged: the only verdict on this content is from whoever wrote the PR (${c.veredito?.verificador ?? 'an author'}). At level ${nivel}, the verifier cannot be the author.`
      : `The PR was not merged: at level ${nivel}, another agent must verify the PR before merging.`
  return {
    texto: `${reason} ${request}`,
    motivo: reason,
    aciona: { repositorio, numero: pr.numero, ramo: pr.ramo || ramo, patchId: pr.patchId, autores: authors },
  }
}

export function ferramentaVerificarPr(d: DepsVerifyPr): Tool {
  return {
    nome: 'verificar_pr',
    grupo: 'comandos',
    nivel: 'escrever',
    descricao:
      "Verifies another agent's PR as an independent verifier: runs the contract and the gates again on a copy of the PR branch (preparar_copia with base origin/<PR branch>) and records your verdict with the reason. " +
      'Read the whole diff (git diff origin/<main>...HEAD) before the PR description and distrust it: green CI and bot approval are not a verdict. ' +
      'Prove the behavior (run the test, open the screen) and say what you saw. Do not touch the code: whoever prepared the branch, opened the PR or checked as author cannot verify. ' +
      'The verdict is valid for that content: a clean rebase keeps it, a content change needs another verification. At levels 2 and 3, the PR only merges with an approving verdict.',
    parametros: obj(
      {
        pasta: str('the copy of the PR branch, at the tip GitHub has'),
        numero: { type: 'number', description: 'the PR number' },
        veredito: { type: 'string', enum: ['approve', 'reject'], description: 'your verdict' },
        motivo: str('why you approve or reject, in a few lines'),
        auditoria: str(
          'what the diff actually does, file by file, and where it differs from the PR description',
        ),
        prova: str('what you ran to prove the behavior and what you saw'),
      },
      ['pasta', 'numero', 'veredito', 'motivo', 'auditoria', 'prova'],
    ),
    risco: () => 'high',
    titulo: (a, t) => t('titulo.pr.conferir', { numero: text(String(a.numero ?? '')).slice(0, 10) }),
    deFora: () => 'command output',
    async executa(ctx, a) {
      const folder = text(a.pasta) || '.'
      const number = Number(a.numero)
      if (!Number.isInteger(number) || number <= 0) throw new Error('give the PR number')
      const verdict = englishVocabulary('verdict', text(a.veredito))
      if (verdict !== 'approve' && verdict !== 'reject') throw new Error('verdict: approve or reject')
      const reason = text(a.motivo).trim()
      const audit = text(a.auditoria).trim()
      const proof = text(a.prova).trim()
      if (!reason || !audit || !proof)
        throw new Error('o veredito pede motivo, auditoria do diff e a prova do comportamento')
      const where = await d.rodaNoAgente(
        ctx,
        `cd ${quotes(folder)} && git rev-parse HEAD && (git remote get-url origin 2>/dev/null || echo) && git status --porcelain`,
      )
      if (where.codigo !== 0) throw new Error(`${folder} is not a git repository`)
      const [sha = '', url = '', ...dirty] = where.saida.split('\n').map((l) => l.trim())
      const repository = remoteRepository(url)
      if (!repository) return 'Not verified: the copy remote is not a GitHub repository that broto can check.'
      const token = await ctx.credencialGit?.().catch(() => null)
      if (!token) return 'Not verified: without GitHub connected to the team, broto cannot read the PR.'
      const remote = await readRemote({
        repositorio: repository,
        token,
        numero: number,
        ...(ctx.rede ? { rede: ctx.rede } : {}),
      })
      if (!remote.ok) return `Not verified: ${remote.motivo}.`
      const { pr } = remote
      if (pr.sha !== sha)
        return `Not verified: the copy is at ${sha.slice(0, 7)} and the PR on GitHub is at ${pr.sha.slice(0, 7)}. Update the copy (git fetch origin and git checkout --detach ${pr.sha}) and run again.`
      if (dirty.some(Boolean))
        return 'Not verified: the copy has an uncommitted change. Whoever verifies does not touch the code; discard the change or prepare another copy.'
      if (!pr.patchId) return 'Not verified: broto could not read the PR diff on GitHub.'
      if (prAuthors(ctx.db, repository, [pr.ramo], pr.patchId).has(ctx.agente.id))
        return `You cannot verify PR ${number}: broto saw you write this content (prepared the branch, opened the PR or checked as author). The verifier is another agent: call a colleague who did not touch this code.`
      const v = await verifyProject(
        (c, seconds) => d.rodaNoAgente(ctx, c, seconds ? { segundos: seconds } : {}),
        folder,
        true,
      )
      const failed = v.portoes.filter((p) => !p.ok).map((p) => p.nome)
      const approved = verdict === 'approve' && v.ok
      const finalReason =
        verdict === 'approve' && !v.ok
          ? `the contract did not pass${failed.length ? ` (${failed.join(', ')})` : ''}. ${reason}`
          : reason
      ctx.db.notePrVerdict({
        workspaceId: ctx.agente.workspaceId,
        repositorio: repository,
        numero: number,
        ramo: pr.ramo,
        patchId: pr.patchId,
        sha,
        verificadorId: ctx.agente.id,
        verificador: ctx.agente.nome,
        aprovado: approved,
        motivo: finalReason.slice(0, 2000),
        auditoria: audit.slice(0, 8000),
        prova: proof.slice(0, 8000),
      })
      rollbackOnAuthor(ctx, {
        repositorio: repository,
        patchId: pr.patchId,
        numero: number,
        aprovado: approved,
        motivo: finalReason.slice(0, 500),
      })
      ctx.db.register({
        workspaceId: ctx.agente.workspaceId,
        tipo: 'contrato.verificado',
        atorTipo: 'agent',
        atorId: ctx.agente.id,
        resumo: `${ctx.agente.nome} verified PR ${number} of ${repository}: ${approved ? 'approved' : 'rejected'}`,
        dados: {
          execucaoId: ctx.execucao.id,
          repositorio: repository,
          ramo: pr.ramo,
          sha,
          patchId: pr.patchId,
          numero: number,
          papel: 'verificador',
          verificadorId: ctx.agente.id,
          verificador: ctx.agente.nome,
          veredito: approved ? 'approve' : 'reject',
          motivo: finalReason.slice(0, 500),
          ok: v.ok,
          regras: v.piorou.length,
          ...(v.contrato ? { regrasNoContrato: v.contrato.regras.length } : {}),
          portoesFalhos: failed,
        },
      })
      if (ctx.execucao.tarefaId && ctx.db.task(ctx.execucao.tarefaId))
        d.guardaProva(ctx, {
          tipo: 'saida',
          titulo: VERIFIER_PROOF,
          texto:
            `PR ${number} · ${sha.slice(0, 7)} · ${approved ? 'approve' : 'reject'}\n${finalReason}\n\nO que o diff faz:\n${audit}\n\nProva:\n${proof}`.slice(
              0,
              8000,
            ),
        })
      if (!approved)
        return [
          `Verdict recorded: PR ${number} is rejected (${finalReason}).`,
          ...v.errosDoContrato.map((e) => `broto.json: ${e}`),
          ...(v.relatorioRegras && !v.ok ? [`Broken rules:\n${v.relatorioRegras}`] : []),
          ...v.portoes.filter((p) => !p.ok).map((p) => `Gate ${p.nome} failed:\n${p.saida}`),
          'Tell the author what to fix; after changing, the PR needs another verification.',
        ].join('\n')
      return `Verdict recorded: you approved PR ${number} (${pr.sha.slice(0, 7)}). It is valid for this content: a clean rebase keeps it, a content change needs another verification.`
    },
  }
}
