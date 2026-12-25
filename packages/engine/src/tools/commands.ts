import { confidenceFile, LEVEL_NAMES, quotes, readiness } from '@broto/types/contract'
import { notePushes } from '../agentPush'
import { blockedStash } from '../brake'
import { overflowNotice } from '../command'
import { contractNudge, whoOf } from '../contractNudge'
import { noteAuthor } from '../prAuthorship'
import {
  checks,
  checkText,
  commandFolder,
  mergeAppByThe,
  mergeGhByThe,
  openPrAppByThe,
  openPrGhByThe,
  remoteRepository,
  verifyProject,
} from '../projectContract'
import { readRemote } from '../remoteGithub'
import { triggerVerifier } from '../triggerVerifier'
import * as verificador from '../verifyPr'
import { type Context, LIMIT, obj, runInAgent, saveProof, str, type Tool, text } from './common'

export function missingProgramHint(code: number, output: string) {
  if (code !== 127) return ''
  const m = /(?:^|\n)(?:sh: (?:line )?(?:\d+: )?)?([\w.+-]+): (?:command )?not found/.exec(output)
  if (!m) return ''
  const program = m[1] as string
  const as =
    program === 'gh'
      ? 'download gh from the official release (github.com/cli/cli/releases, the linux_amd64 or linux_arm64 .tar.gz, according to uname -m) and put the binary in .ferramentas/bin'
      : program === 'node' || program === 'npm' || program === 'npx'
        ? 'use bun instead (bun install, bun run, bunx), or download the official Node (nodejs.org/dist, linux-x64 or linux-arm64) and put its bin folder in .ferramentas/bin'
        : 'install it in your folder: npm i -g <package> lands in .ferramentas/, and a binary downloaded from the official site goes in .ferramentas/bin'
  return `\n[${program} is not installed here. No need to ask permission: ${as}. Both folders are already on the PATH.]`
}

async function verifyInAgent(ctx: Context, folder: string, withGates: boolean) {
  const v = await verifyProject(
    (c, seconds) => runInAgent(ctx, c, seconds ? { segundos: seconds } : {}),
    folder,
    withGates,
  )
  const attempt =
    v.contrato || v.errosDoContrato.length || v.repositorio
      ? checks.note(ctx.agente.id, ctx.execucao.id, v)
      : 0
  if (v.repositorio)
    noteAuthor(ctx.db, 'checked', {
      workspaceId: ctx.agente.workspaceId,
      repositorio: v.repositorio,
      agenteId: ctx.agente.id,
      ramo: v.ramo,
      patchId: v.patchId ?? null,
    })
  if (v.contrato || v.errosDoContrato.length)
    ctx.db.register({
      workspaceId: ctx.agente.workspaceId,
      tipo: 'contrato.verificado',
      atorTipo: 'agent',
      atorId: ctx.agente.id,
      resumo: `${ctx.agente.nome} checked the contract of ${v.repositorio ?? v.raiz}: ${v.ok ? 'passed' : 'did not pass'}`,
      dados: {
        execucaoId: ctx.execucao.id,
        repositorio: v.repositorio ?? v.raiz,
        ramo: v.ramo,
        sha: v.sha,
        patchId: v.patchId ?? null,
        papel: 'autor',
        verificadorId: ctx.agente.id,
        verificador: ctx.agente.nome,
        ok: v.ok,
        regras: v.piorou.length,
        ...(v.contrato ? { regrasNoContrato: v.contrato.regras.length } : {}),
        portoesFalhos: v.portoes.filter((p) => !p.ok).map((p) => p.nome),
      },
    })
  if (v.ok && v.contrato && v.portoes.length && ctx.execucao.tarefaId && ctx.db.task(ctx.execucao.tarefaId))
    saveProof(ctx, {
      tipo: 'saida',
      titulo: verificador.PROVA_DO_CONTRATO,
      texto: `${v.ramo} · ${v.sha.slice(0, 7)}\n${v.contrato.regras.length} rules up to date\n${v.portoes.map((p) => `passed  ${p.nome}`).join('\n')}`,
    })
  return { v, texto: checkText(v, Math.max(attempt, 1)) }
}

async function canMerge(
  ctx: Context,
  root: string,
  repository: string | null,
  number: number | null,
  branch: string,
): Promise<string | null> {
  const call = 'Leave the PR ready, with the proofs, and call the person to merge it.'
  if (!repository)
    return `The PR was not merged: the remote is not a GitHub repository that broto can check. ${call}`
  const token = await ctx.credencialGit?.().catch(() => null)
  if (!token)
    return `The PR was not merged: without GitHub connected to the team, broto cannot read the contract on the remote. ${call}`
  const remote = await readRemote({
    repositorio: repository,
    token,
    numero: number,
    ramo: branch,
    ...(ctx.rede ? { rede: ctx.rede } : {}),
  })
  if (!remote.ok) return `The PR was not merged: ${remote.motivo}. ${call}`
  const seenNot = verificador.naoConferido(ctx.agente.id, root, repository, remote.pr)
  if (seenNot) return seenNot
  const main = remote.contrato
  if (!main) return null
  const level = main.confianca?.nivel ?? 0
  const recent = ctx.db
    .events(ctx.agente.workspaceId, 20, { tipo: 'contrato.verificado', dado: ['repositorio', repository] })
    .map((e) => (e.dados as { ok?: boolean }).ok === true)
  const task = ctx.execucao.tarefaId ? ctx.db.task(ctx.execucao.tarefaId) : null
  const hasProof = !!task?.provas.some((p) => !verificador.PROVAS_DO_BROTO.has(p.titulo))
  const r = readiness(level, main, { ...remote.historico, verificacoes: recent }, hasProof)
  if (!r.pode)
    return `The PR was not merged: ${r.motivos.join('; ')}. ${call} The trust level (${LEVEL_NAMES[level]}) only changes in the broto.json of the main branch, by a person.`
  if (remote.pr.base !== remote.principal)
    return `The PR was not merged: it goes to ${remote.pr.base}, not to ${remote.principal}. ${call}`
  const sensitive = [...new Set(remote.pr.arquivos.filter((a) => confidenceFile(a, main)))]
  if (sensitive.length)
    return `The PR was not merged: it changes what defines the project trust (${sensitive.slice(0, 5).join(', ')}). Whoever changes the contract does not approve it. ${call}`
  const miss = verificador.faltaVeredito({
    db: ctx.db,
    workspaceId: ctx.agente.workspaceId,
    repositorio: repository,
    ramo: branch,
    nivel: level,
    chamar: call,
    agente: ctx.agente.id,
    pr: remote.pr,
  })
  if (!miss) return null
  return miss.aciona ? `${miss.motivo} ${triggerVerifier(ctx, miss.aciona)}` : miss.texto
}

const prNumber = (a: Record<string, unknown>) => {
  const n = Number(a.pullNumber ?? a.pull_number ?? a.number)
  return Number.isInteger(n) && n > 0 ? n : null
}

export function mergeNumber(command: string): number | null {
  const m = /gh\s+pr\s+merge\s+(?:\S*\/pull\/)?(\d+)\b/.exec(command)
  return m ? Number(m[1]) : null
}

export async function prGateBefore(
  ctx: Context,
  name: string,
  a: Record<string, unknown>,
): Promise<string | null> {
  if (name === 'rodar_comando') {
    const command = text(a.comando)
    if (!openPrGhByThe(command)) return null
    const folder = commandFolder(command)
    const where = await runInAgent(
      ctx,
      `cd ${quotes(folder)} && git rev-parse --show-toplevel HEAD && git rev-parse --abbrev-ref HEAD && (git remote get-url origin 2>/dev/null || echo)`,
    ).catch(() => null)
    if (where?.codigo !== 0) return null
    const [root = '', sha = '', currentBranch = '', remote = ''] = where.saida
      .split('\n')
      .map((l) => l.trim())
    const repository = remoteRepository(remote)
    if (repository)
      noteAuthor(ctx.db, mergeGhByThe(command) ? 'asked_to_merge' : 'opened_pr', {
        workspaceId: ctx.agente.workspaceId,
        repositorio: repository,
        agenteId: ctx.agente.id,
        ramo: currentBranch,
        numero: mergeNumber(command),
      })
    if (!checks.passedInCommit(ctx.agente.id, root, sha)) {
      const { v, texto: t } = await verifyInAgent(ctx, folder, true)
      if (!v.contrato && !v.errosDoContrato.length && !mergeGhByThe(command)) return null
      if (!v.ok) return `The PR was not opened: the project contract must pass first.\n\n${t}`
    }
    if (!mergeGhByThe(command)) return null
    return canMerge(ctx, root, repository, mergeNumber(command), currentBranch)
  }
  if (openPrAppByThe(name)) {
    const repository = `${text(a.owner)}/${text(a.repo)}`.toLowerCase()
    const branch = (text(a.head) || text(a.branch)).replace(/^[^:]+:/, '')
    noteAuthor(ctx.db, mergeAppByThe(name) ? 'asked_to_merge' : 'opened_pr', {
      workspaceId: ctx.agente.workspaceId,
      repositorio: repository,
      agenteId: ctx.agente.id,
      ramo: branch,
      numero: prNumber(a),
    })
    if (mergeAppByThe(name)) {
      const root = checks.branchRoot(ctx.agente.id, repository, branch)
      if (!root || !checks.passedInBranch(ctx.agente.id, repository, branch))
        return `The PR was not merged: broto did not see verificar_projeto pass on branch ${branch || '(no branch)'} of ${repository}. Run verificar_projeto in the repository folder, fix whatever fails and try again.`
      return canMerge(ctx, root, repository, prNumber(a), branch)
    }
    if (!checks.hasContract(repository)) return null
    if (branch && checks.passedInBranch(ctx.agente.id, repository, branch)) return null
    return `The PR was not opened: ${repository} has a project contract (broto.json) and branch ${branch || '(no branch)'} has not passed it yet. Run verificar_projeto in the repository folder, fix whatever fails and try again.`
  }
  return null
}

export function adrNumbers(output: string) {
  const n: number[] = []
  for (const line of output.split('\n')) {
    const name = line.trim().split('/').at(-1) ?? ''
    if (name.endsWith('.md') && /^\d{4}-/.test(name)) n.push(Number(name.slice(0, 4)))
  }
  return n
}

export const COMMANDS_ORDER = 2

export const commandsTools: Tool[] = [
  {
    nome: 'rodar_comando',
    grupo: 'comandos',
    nivel: 'escrever',
    descricao:
      'Runs a terminal command (bash) in your folder, with a time limit (60 s by default) and an output limit; past the limit, the command is stopped. With segredos, the vault keys enter as environment variables (you do not see the values). ' +
      'git and gh on github.com already use the GitHub connected to the team, when you write to the GitHub app: clone, branch, commit, push and gh pr work without a key in the vault.',
    parametros: obj(
      {
        comando: str('the command'),
        segredos: {
          type: 'array',
          items: { type: 'string' },
          description: 'names of vault keys, like GITHUB_TOKEN',
        },
      },
      ['comando'],
    ),
    risco: () => 'high',
    titulo: (a, t) =>
      Array.isArray(a.segredos) && a.segredos.length
        ? t('titulo.comando.rodarCom', {
            comando: text(a.comando).slice(0, 80),
            segredos: a.segredos.join(', '),
          })
        : t('titulo.comando.rodar', { comando: text(a.comando).slice(0, 80) }),
    deFora: () => 'command output',
    async executa(ctx, a) {
      const command = text(a.comando)
      const withoutStash = blockedStash(command)
      if (withoutStash) throw new Error(withoutStash)
      await notePushes(ctx, command)
      const block = await prGateBefore(ctx, 'rodar_comando', a)
      if (block) return block
      const r = await runInAgent(ctx, command, {
        segredos: Array.isArray(a.segredos) ? a.segredos.map(String) : [],
      })
      const body = r.saida.slice(0, LIMIT) || '(no output)'
      return `${r.estouro ? `${overflowNotice(r.estouro, r.lim)}\n` : ''}exit code ${r.codigo}\n${body}${missingProgramHint(r.codigo, r.saida)}`
    },
  },
  {
    nome: 'reservar_adr',
    grupo: 'comandos',
    nivel: 'escrever',
    descricao:
      "Reserves the next ADR number of a repository, for you and for 7 days: looks at docs/adr on main, in open PRs and at colleagues' reservations. " +
      'Use it before creating the ADR file; never guess the next number, because several agents used to pick the same one at the same time.',
    parametros: obj(
      {
        pasta: str('the repository folder inside yours; default: your folder'),
        assunto: str('the ADR subject, short'),
      },
      ['assunto'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.adr.reservar', { assunto: text(a.assunto).slice(0, 60) }),
    async executa(ctx, a) {
      const folder = text(a.pasta) || '.'
      const r = await runInAgent(
        ctx,
        `cd ${quotes(folder)} && echo "REPO $(git remote get-url origin 2>/dev/null)" && git fetch -q origin 2>/dev/null; ` +
          'for ref in origin/HEAD origin/main origin/master HEAD; do git ls-tree --name-only "$ref" docs/adr/ 2>/dev/null && break; done; ' +
          "gh pr list --state open --limit 50 --json files --jq '.[].files[].path' 2>/dev/null; true",
      )
      const repo =
        /^REPO (.*)$/m
          .exec(r.saida)?.[1]
          ?.trim()
          .replace(/\.git$/, '') || folder
      const used = adrNumbers(r.saida)
      if (!used.length && r.codigo !== 0)
        throw new Error(`could not read docs/adr in ${folder}: ${r.saida.slice(-300)}`)
      const week = Date.now() - 7 * 24 * 3_600_000
      const reserved = ctx.db
        .events(ctx.agente.workspaceId, 2000, { desde: week, tipo: 'adr.reservado' })
        .filter((ev) => ev.dados?.repo === repo)
        .map((ev) => Number(ev.dados?.numero) || 0)
      const number = Math.max(0, ...used, ...reserved) + 1
      const id = String(number).padStart(4, '0')
      ctx.db.register({
        workspaceId: ctx.agente.workspaceId,
        tipo: 'adr.reservado',
        atorTipo: 'agent',
        atorId: ctx.agente.id,
        resumo: `${ctx.agente.nome} reserved ADR ${id} (${text(a.assunto).slice(0, 80)})`,
        dados: { repo, numero: number, assunto: text(a.assunto).slice(0, 200), execucaoId: ctx.execucao.id },
      })
      return `Use ADR ${id}: it is reserved for you for 7 days. The highest in use was ${String(Math.max(0, ...used)).padStart(4, '0')}${reserved.length ? `, and colleagues already reserved up to ${String(Math.max(...reserved)).padStart(4, '0')}` : ''}.`
    },
  },
  {
    nome: 'verificar_projeto',
    grupo: 'comandos',
    nivel: 'escrever',
    descricao:
      'Checks the project contract (broto.json at the repository root): the rules with the ratchet and the gates (lint, types, tests...). ' +
      'Run it before saying you are done and before opening a PR: the PR only goes out with the contract passing on the commit. Failed? Fix the cause and run again; ' +
      'never turn the check off or work around the rule. After 3 failures on the same job, stop and call the person.',
    parametros: obj(
      {
        pasta: str('the repository folder inside yours; default: your folder'),
        portoes: { type: 'boolean', description: 'also run the gates; default yes' },
      },
      [],
    ),
    risco: () => 'high',
    titulo: (a, t) =>
      a.pasta
        ? t('titulo.contrato.conferirDe', { pasta: text(a.pasta).slice(0, 60) })
        : t('titulo.contrato.conferir'),
    deFora: () => 'command output',
    async executa(ctx, a) {
      const { v, texto: t } = await verifyInAgent(ctx, text(a.pasta) || '.', a.portoes !== false)
      if (v.contrato || v.errosDoContrato.length || !v.repositorio) return t
      return `${t}${contractNudge(ctx.db, whoOf(ctx), v.repositorio)}`
    },
  },
  verificador.ferramentaVerificarPr({ rodaNoAgente: runInAgent, guardaProva: saveProof }),
  {
    nome: 'preparar_copia',
    grupo: 'comandos',
    nivel: 'escrever',
    descricao:
      'Prepares your working copy of a repository: a shared clone in compartilhada/repos (made once, then only updated) ' +
      'and a copy that is only yours (git worktree) on a new branch, in trabalhos/. Each job has its own copy, and several agents work on the same repository without stepping on each other. ' +
      'Use it whenever you are going to change code. When you finish and after the PR, remove it with remover_copia.',
    parametros: obj(
      {
        repositorio: str('repository address (https or git@) or folder of an existing clone'),
        ramo: str('name of the new branch, like feat/drag-cards'),
        base: str('where the branch starts from; default: the main branch of the remote'),
      },
      ['repositorio', 'ramo'],
    ),
    risco: () => 'high',
    titulo: (a, t) =>
      t('titulo.copia.preparar', {
        repositorio: text(a.repositorio).slice(0, 60),
        ramo: text(a.ramo).slice(0, 40),
      }),
    deFora: () => 'command output',
    async executa(ctx, a) {
      const repo = text(a.repositorio).trim()
      const branch = text(a.ramo).trim()
      if (!/^[A-Za-z0-9._/-]+$/.test(branch) || branch.startsWith('-') || branch.includes('..'))
        throw new Error('invalid branch name: letters, numbers, dot, hyphen and slash')
      const remote = /^(https:\/\/|git@)/.test(repo)
      const name = (
        remoteRepository(repo) ??
        repo
          .replace(/\.git$/, '')
          .split('/')
          .filter(Boolean)
          .slice(-2)
          .join('/')
      )
        .replace(/[^A-Za-z0-9._-]+/g, '__')
        .toLowerCase()
      if (!name) throw new Error('I did not recognize the repository')
      const mirror = remote ? `compartilhada/repos/${name}` : repo
      const destination = `trabalhos/${ctx.execucao.id.slice(0, 8)}-${branch.replace(/[^A-Za-z0-9._-]+/g, '-')}`
      const steps = [
        remote
          ? `if [ -d ${quotes(`${mirror}/.git`)} ]; then git -C ${quotes(mirror)} fetch -q --prune origin; else mkdir -p compartilhada/repos && git clone -q ${quotes(repo)} ${quotes(mirror)}; fi`
          : `git -C ${quotes(mirror)} fetch -q --prune origin`,
        `base=${text(a.base).trim() ? quotes(text(a.base).trim()) : `"$(git -C ${quotes(mirror)} symbolic-ref -q --short refs/remotes/origin/HEAD || echo origin/main)"`}`,
        `git -C ${quotes(mirror)} worktree prune`,
        `git -C ${quotes(mirror)} worktree add -q -b ${quotes(branch)} "$PWD/${destination}" "$base"`,
        `echo "ready: ${destination} (branch ${branch}, from $base)"`,
      ]
      const r = await runInAgent(ctx, steps.join(' && '), { segundos: 300 })
      if (r.codigo !== 0) throw new Error(r.saida.slice(-1500) || 'could not prepare the copy')
      const origin = remote
        ? repo
        : (await runInAgent(ctx, `git -C ${quotes(mirror)} remote get-url origin`).catch(() => null))?.saida
      const ofRemote = remoteRepository(origin ?? '')
      if (ofRemote)
        noteAuthor(ctx.db, 'created_branch', {
          workspaceId: ctx.agente.workspaceId,
          repositorio: ofRemote,
          agenteId: ctx.agente.id,
          ramo: branch,
        })
      const withoutContract =
        ofRemote && (await runInAgent(ctx, `test -f ${quotes(`${destination}/broto.json`)}`)).codigo !== 0
      return `${r.saida.trim().split('\n').at(-1)}\nWork in ${destination}. Run verificar_projeto with pasta "${destination}" before the PR.${withoutContract ? contractNudge(ctx.db, whoOf(ctx), ofRemote) : ''}`
    },
  },
  {
    nome: 'remover_copia',
    grupo: 'comandos',
    nivel: 'escrever',
    descricao:
      'Removes a working copy made with preparar_copia, after the PR. Refuses if there is an uncommitted change or an unpushed commit, unless forcar is true.',
    parametros: obj(
      {
        pasta: str('the copy folder, like trabalhos/ab12cd34-feat-x'),
        forcar: { type: 'boolean', description: 'remove even with unsaved work' },
      },
      ['pasta'],
    ),
    risco: () => 'high',
    titulo: (a, t) => t('titulo.copia.remover', { pasta: text(a.pasta).slice(0, 60) }),
    async executa(ctx, a) {
      const folder = text(a.pasta).trim().replace(/\/+$/, '')
      if (!/^trabalhos\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(folder) || folder.includes('..'))
        throw new Error('I only remove copies in trabalhos/, one folder at a time and without ..')
      const p = quotes(folder)
      if (a.forcar !== true) {
        const pending = await runInAgent(
          ctx,
          `git -C ${p} status --porcelain; if git -C ${p} rev-parse -q --verify @{u} >/dev/null; then git -C ${p} log --oneline @{u}..HEAD; else git -C ${p} log --oneline origin/HEAD..HEAD 2>/dev/null; fi`,
        )
        if (pending.saida.trim())
          return `The copy has unsaved work (an uncommitted change or an unpushed commit) and was left where it is:\n${pending.saida.trim().slice(0, 1500)}\nCommit and push, or use forcar if it can be thrown away.`
      }
      const r = await runInAgent(
        ctx,
        `comum="$(git -C ${p} rev-parse --path-format=absolute --git-common-dir)" && git -C "$comum/.." worktree remove --force "$PWD/${folder}" && git -C "$comum/.." worktree prune`,
      )
      if (r.codigo !== 0) throw new Error(r.saida.slice(-1000))
      return `Copy ${folder} removed.`
    },
  },
]
