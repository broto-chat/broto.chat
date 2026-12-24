import type { Banco } from '@broto/db'
import { type Id, type ProvaTarefa, vocabularioEmIngles } from '@broto/tipos'
import { aspas } from '@broto/tipos/contrato'
import { type PrParaVerificar, voltaAoAutor } from './acionaVerificador'
import { anotaAutor, autoresDoPr, consultaVeredito } from './autoriaPr'
import { type Rodar, repositorioDoRemoto, verificacoes, verificaProjeto } from './contratoProjeto'
import type { Contexto, Ferramenta } from './ferramentas/comum'
import { lerRemoto } from './remotoGithub'

export const NIVEL_COM_VERIFICADOR = 2
export const PROVA_DO_VERIFICADOR = 'Independent PR verification'
export const PROVA_DO_CONTRATO = 'O contrato do projeto passou'
export const PROVAS_DO_BROTO = new Set([PROVA_DO_CONTRATO, PROVA_DO_VERIFICADOR])

export interface DepsVerificarPr {
  rodaNoAgente: (ctx: Contexto, comando: string, op?: { segundos?: number }) => ReturnType<Rodar>
  guardaProva: (ctx: Contexto, prova: Omit<ProvaTarefa, 'id' | 'em'>) => unknown
}

const texto = (v: unknown) => (typeof v === 'string' ? v : '')
const str = (description: string) => ({ type: 'string', description })
const obj = (props: Record<string, unknown>, obrigatorios: string[] = []) => ({
  type: 'object',
  properties: props,
  required: obrigatorios,
})

export function naoConferido(
  agenteId: string,
  raiz: string,
  repositorio: string,
  pr: { sha: string; patchId: string | null },
): string | null {
  if (verificacoes.passouNoCommit(agenteId, raiz, pr.sha)) return null
  if (pr.patchId && verificacoes.passouNoPatch(agenteId, repositorio, pr.patchId)) return null
  return `The PR was not merged: broto did not see verificar_projeto pass on what GitHub has in the PR. It did not pass on the commit GitHub has in the PR (${pr.sha.slice(0, 7)}) nor on a commit with the same content. Push, run verificar_projeto in the folder and try again.`
}

export interface PedidoDeJuntar {
  db: Banco
  workspaceId: Id
  repositorio: string
  ramo: string
  nivel: number
  agente: string
  chamar: string
  pr: { patchId: string | null; ramo: string; numero: number }
}

export interface FaltaVeredito {
  texto: string
  motivo: string
  aciona: PrParaVerificar | null
}

const so = (texto: string): FaltaVeredito => ({ texto, motivo: texto, aciona: null })

export function faltaVeredito({
  db,
  workspaceId,
  repositorio,
  ramo,
  nivel,
  agente,
  chamar,
  pr,
}: PedidoDeJuntar): FaltaVeredito | null {
  if (nivel < NIVEL_COM_VERIFICADOR) return null
  const pedir = `Ask a colleague who did not write this code: they prepare a copy of the PR branch (preparar_copia with base origin/${pr.ramo || ramo || '<PR branch>'}) and run verificar_pr with number ${pr.numero}. The verdict is valid for this content: a clean rebase keeps it, a content change needs another.`
  if (!pr.patchId)
    return so(
      `The PR was not merged: broto could not read the PR diff on GitHub to check the verifier's verdict. ${chamar}`,
    )
  anotaAutor(db, 'asked_to_merge', {
    workspaceId,
    repositorio,
    agenteId: agente,
    ramo: pr.ramo || ramo,
    patchId: pr.patchId,
    numero: pr.numero,
  })
  const autores = autoresDoPr(db, repositorio, [pr.ramo, ramo], pr.patchId)
  autores.add(agente)
  const c = consultaVeredito(db, workspaceId, repositorio, pr.patchId, autores)
  if (c.ok) return null
  if (c.falta === 'reprovado')
    return so(
      `The PR was not merged: ${c.veredito?.verificador ?? 'the verifier'} rejected this content: ${c.veredito?.motivo ?? ''}. Fix the cause and ask for another verification. ${chamar}`,
    )
  const motivo =
    c.falta === 'autor'
      ? `The PR was not merged: the only verdict on this content is from whoever wrote the PR (${c.veredito?.verificador ?? 'an author'}). At level ${nivel}, the verifier cannot be the author.`
      : `The PR was not merged: at level ${nivel}, another agent must verify the PR before merging.`
  return {
    texto: `${motivo} ${pedir}`,
    motivo,
    aciona: { repositorio, numero: pr.numero, ramo: pr.ramo || ramo, patchId: pr.patchId, autores },
  }
}

export function ferramentaVerificarPr(d: DepsVerificarPr): Ferramenta {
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
    titulo: (a) => `Verify PR ${texto(String(a.numero ?? '')).slice(0, 10)}`,
    deFora: () => 'command output',
    async executa(ctx, a) {
      const pasta = texto(a.pasta) || '.'
      const numero = Number(a.numero)
      if (!Number.isInteger(numero) || numero <= 0) throw new Error('give the PR number')
      const veredito = vocabularioEmIngles('verdict', texto(a.veredito))
      if (veredito !== 'approve' && veredito !== 'reject') throw new Error('verdict: approve or reject')
      const motivo = texto(a.motivo).trim()
      const auditoria = texto(a.auditoria).trim()
      const prova = texto(a.prova).trim()
      if (!motivo || !auditoria || !prova)
        throw new Error('o veredito pede motivo, auditoria do diff e a prova do comportamento')
      const onde = await d.rodaNoAgente(
        ctx,
        `cd ${aspas(pasta)} && git rev-parse HEAD && (git remote get-url origin 2>/dev/null || echo) && git status --porcelain`,
      )
      if (onde.codigo !== 0) throw new Error(`${pasta} is not a git repository`)
      const [sha = '', url = '', ...sujos] = onde.saida.split('\n').map((l) => l.trim())
      const repositorio = repositorioDoRemoto(url)
      if (!repositorio)
        return 'Not verified: the copy remote is not a GitHub repository that broto can check.'
      const token = await ctx.credencialGit?.().catch(() => null)
      if (!token) return 'Not verified: without GitHub connected to the team, broto cannot read the PR.'
      const remoto = await lerRemoto({ repositorio, token, numero, ...(ctx.rede ? { rede: ctx.rede } : {}) })
      if (!remoto.ok) return `Not verified: ${remoto.motivo}.`
      const { pr } = remoto
      if (pr.sha !== sha)
        return `Not verified: the copy is at ${sha.slice(0, 7)} and the PR on GitHub is at ${pr.sha.slice(0, 7)}. Update the copy (git fetch origin and git checkout --detach ${pr.sha}) and run again.`
      if (sujos.some(Boolean))
        return 'Not verified: the copy has an uncommitted change. Whoever verifies does not touch the code; discard the change or prepare another copy.'
      if (!pr.patchId) return 'Not verified: broto could not read the PR diff on GitHub.'
      if (autoresDoPr(ctx.db, repositorio, [pr.ramo], pr.patchId).has(ctx.agente.id))
        return `You cannot verify PR ${numero}: broto saw you write this content (prepared the branch, opened the PR or checked as author). The verifier is another agent: call a colleague who did not touch this code.`
      const v = await verificaProjeto(
        (c, segundos) => d.rodaNoAgente(ctx, c, segundos ? { segundos } : {}),
        pasta,
        true,
      )
      const falhos = v.portoes.filter((p) => !p.ok).map((p) => p.nome)
      const aprovado = veredito === 'approve' && v.ok
      const motivoFinal =
        veredito === 'approve' && !v.ok
          ? `the contract did not pass${falhos.length ? ` (${falhos.join(', ')})` : ''}. ${motivo}`
          : motivo
      ctx.db.anotaVereditoPr({
        workspaceId: ctx.agente.workspaceId,
        repositorio,
        numero,
        ramo: pr.ramo,
        patchId: pr.patchId,
        sha,
        verificadorId: ctx.agente.id,
        verificador: ctx.agente.nome,
        aprovado,
        motivo: motivoFinal.slice(0, 2000),
        auditoria: auditoria.slice(0, 8000),
        prova: prova.slice(0, 8000),
      })
      voltaAoAutor(ctx, {
        repositorio,
        patchId: pr.patchId,
        numero,
        aprovado,
        motivo: motivoFinal.slice(0, 500),
      })
      ctx.db.registra({
        workspaceId: ctx.agente.workspaceId,
        tipo: 'contrato.verificado',
        atorTipo: 'agent',
        atorId: ctx.agente.id,
        resumo: `${ctx.agente.nome} verificou o PR ${numero} de ${repositorio}: ${aprovado ? 'aprovou' : 'reprovou'}`,
        dados: {
          execucaoId: ctx.execucao.id,
          repositorio,
          ramo: pr.ramo,
          sha,
          patchId: pr.patchId,
          numero,
          papel: 'verificador',
          verificadorId: ctx.agente.id,
          verificador: ctx.agente.nome,
          veredito: aprovado ? 'approve' : 'reject',
          motivo: motivoFinal.slice(0, 500),
          ok: v.ok,
          regras: v.piorou.length,
          ...(v.contrato ? { regrasNoContrato: v.contrato.regras.length } : {}),
          portoesFalhos: falhos,
        },
      })
      if (ctx.execucao.tarefaId && ctx.db.tarefa(ctx.execucao.tarefaId))
        d.guardaProva(ctx, {
          tipo: 'saida',
          titulo: PROVA_DO_VERIFICADOR,
          texto:
            `PR ${numero} · ${sha.slice(0, 7)} · ${aprovado ? 'approve' : 'reject'}\n${motivoFinal}\n\nO que o diff faz:\n${auditoria}\n\nProva:\n${prova}`.slice(
              0,
              8000,
            ),
        })
      if (!aprovado)
        return [
          `Verdict recorded: PR ${numero} is rejected (${motivoFinal}).`,
          ...v.errosDoContrato.map((e) => `broto.json: ${e}`),
          ...(v.relatorioRegras && !v.ok ? [`Broken rules:\n${v.relatorioRegras}`] : []),
          ...v.portoes.filter((p) => !p.ok).map((p) => `Gate ${p.nome} failed:\n${p.saida}`),
          'Tell the author what to fix; after changing, the PR needs another verification.',
        ].join('\n')
      return `Verdict recorded: you approved PR ${numero} (${pr.sha.slice(0, 7)}). It is valid for this content: a clean rebase keeps it, a content change needs another verification.`
    },
  }
}
