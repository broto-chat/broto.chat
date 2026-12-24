import { confidenceFile, LEVEL_NAMES, quotes, readiness } from '@broto/tipos/contract'
import { acionaVerificador } from '../acionaVerificador'
import { anotaAutor } from '../autoriaPr'
import { avisoDeEstouro } from '../comando'
import { contractNudge, quemDe } from '../contractNudge'
import {
  abrePrPeloApp,
  abrePrPeloGh,
  juntaPeloApp,
  juntaPeloGh,
  pastaDoComando,
  repositorioDoRemoto,
  textoDaVerificacao,
  verificacoes,
  verificaProjeto,
} from '../contratoProjeto'
import { stashBarrado } from '../freio'
import { anotaPushes } from '../pushDoAgente'
import { lerRemoto } from '../remotoGithub'
import * as verificador from '../verificarPr'
import { type Contexto, type Ferramenta, guardaProva, LIMITE, obj, rodaNoAgente, str, texto } from './comum'

export function dicaDeProgramaFaltando(codigo: number, saida: string) {
  if (codigo !== 127) return ''
  const m = /(?:^|\n)(?:sh: (?:line )?(?:\d+: )?)?([\w.+-]+): (?:command )?not found/.exec(saida)
  if (!m) return ''
  const programa = m[1] as string
  const como =
    programa === 'gh'
      ? 'download gh from the official release (github.com/cli/cli/releases, the linux_amd64 or linux_arm64 .tar.gz, according to uname -m) and put the binary in .ferramentas/bin'
      : programa === 'node' || programa === 'npm' || programa === 'npx'
        ? 'use bun instead (bun install, bun run, bunx), or download the official Node (nodejs.org/dist, linux-x64 or linux-arm64) and put its bin folder in .ferramentas/bin'
        : 'install it in your folder: npm i -g <package> lands in .ferramentas/, and a binary downloaded from the official site goes in .ferramentas/bin'
  return `\n[${programa} is not installed here. No need to ask permission: ${como}. Both folders are already on the PATH.]`
}

async function verificaNoAgente(ctx: Contexto, pasta: string, comPortoes: boolean) {
  const v = await verificaProjeto(
    (c, segundos) => rodaNoAgente(ctx, c, segundos ? { segundos } : {}),
    pasta,
    comPortoes,
  )
  const tentativa =
    v.contrato || v.errosDoContrato.length || v.repositorio
      ? verificacoes.anota(ctx.agente.id, ctx.execucao.id, v)
      : 0
  if (v.repositorio)
    anotaAutor(ctx.db, 'checked', {
      workspaceId: ctx.agente.workspaceId,
      repositorio: v.repositorio,
      agenteId: ctx.agente.id,
      ramo: v.ramo,
      patchId: v.patchId ?? null,
    })
  if (v.contrato || v.errosDoContrato.length)
    ctx.db.registra({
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
  if (v.ok && v.contrato && v.portoes.length && ctx.execucao.tarefaId && ctx.db.tarefa(ctx.execucao.tarefaId))
    guardaProva(ctx, {
      tipo: 'saida',
      titulo: verificador.PROVA_DO_CONTRATO,
      texto: `${v.ramo} · ${v.sha.slice(0, 7)}\n${v.contrato.regras.length} rules up to date\n${v.portoes.map((p) => `passed  ${p.nome}`).join('\n')}`,
    })
  return { v, texto: textoDaVerificacao(v, Math.max(tentativa, 1)) }
}

async function podeJuntar(
  ctx: Contexto,
  raiz: string,
  repositorio: string | null,
  numero: number | null,
  ramo: string,
): Promise<string | null> {
  const chamar = 'Leave the PR ready, with the proofs, and call the person to merge it.'
  if (!repositorio)
    return `The PR was not merged: the remote is not a GitHub repository that broto can check. ${chamar}`
  const token = await ctx.credencialGit?.().catch(() => null)
  if (!token)
    return `The PR was not merged: without GitHub connected to the team, broto cannot read the contract on the remote. ${chamar}`
  const remoto = await lerRemoto({
    repositorio,
    token,
    numero,
    ramo,
    ...(ctx.rede ? { rede: ctx.rede } : {}),
  })
  if (!remoto.ok) return `The PR was not merged: ${remoto.motivo}. ${chamar}`
  const naoVisto = verificador.naoConferido(ctx.agente.id, raiz, repositorio, remoto.pr)
  if (naoVisto) return naoVisto
  const principal = remoto.contrato
  if (!principal) return null
  const nivel = principal.confianca?.nivel ?? 0
  const recentes = ctx.db
    .eventos(ctx.agente.workspaceId, 20, { tipo: 'contrato.verificado', dado: ['repositorio', repositorio] })
    .map((e) => (e.dados as { ok?: boolean }).ok === true)
  const tarefa = ctx.execucao.tarefaId ? ctx.db.tarefa(ctx.execucao.tarefaId) : null
  const temProva = !!tarefa?.provas.some((p) => !verificador.PROVAS_DO_BROTO.has(p.titulo))
  const r = readiness(nivel, principal, { ...remoto.historico, verificacoes: recentes }, temProva)
  if (!r.pode)
    return `The PR was not merged: ${r.motivos.join('; ')}. ${chamar} The trust level (${LEVEL_NAMES[nivel]}) only changes in the broto.json of the main branch, by a person.`
  if (remoto.pr.base !== remoto.principal)
    return `The PR was not merged: it goes to ${remoto.pr.base}, not to ${remoto.principal}. ${chamar}`
  const sensiveis = [...new Set(remoto.pr.arquivos.filter((a) => confidenceFile(a, principal)))]
  if (sensiveis.length)
    return `The PR was not merged: it changes what defines the project trust (${sensiveis.slice(0, 5).join(', ')}). Whoever changes the contract does not approve it. ${chamar}`
  const falta = verificador.faltaVeredito({
    db: ctx.db,
    workspaceId: ctx.agente.workspaceId,
    repositorio,
    ramo,
    nivel,
    chamar,
    agente: ctx.agente.id,
    pr: remoto.pr,
  })
  if (!falta) return null
  return falta.aciona ? `${falta.motivo} ${acionaVerificador(ctx, falta.aciona)}` : falta.texto
}

const numeroDoPr = (a: Record<string, unknown>) => {
  const n = Number(a.pullNumber ?? a.pull_number ?? a.number)
  return Number.isInteger(n) && n > 0 ? n : null
}

export function numeroDoMerge(comando: string): number | null {
  const m = /gh\s+pr\s+merge\s+(?:\S*\/pull\/)?(\d+)\b/.exec(comando)
  return m ? Number(m[1]) : null
}

export async function portaoAntesDoPr(
  ctx: Contexto,
  nome: string,
  a: Record<string, unknown>,
): Promise<string | null> {
  if (nome === 'rodar_comando') {
    const comando = texto(a.comando)
    if (!abrePrPeloGh(comando)) return null
    const pasta = pastaDoComando(comando)
    const onde = await rodaNoAgente(
      ctx,
      `cd ${quotes(pasta)} && git rev-parse --show-toplevel HEAD && git rev-parse --abbrev-ref HEAD && (git remote get-url origin 2>/dev/null || echo)`,
    ).catch(() => null)
    if (onde?.codigo !== 0) return null
    const [raiz = '', sha = '', ramoAtual = '', remoto = ''] = onde.saida.split('\n').map((l) => l.trim())
    const repositorio = repositorioDoRemoto(remoto)
    if (repositorio)
      anotaAutor(ctx.db, juntaPeloGh(comando) ? 'asked_to_merge' : 'opened_pr', {
        workspaceId: ctx.agente.workspaceId,
        repositorio,
        agenteId: ctx.agente.id,
        ramo: ramoAtual,
        numero: numeroDoMerge(comando),
      })
    if (!verificacoes.passouNoCommit(ctx.agente.id, raiz, sha)) {
      const { v, texto: t } = await verificaNoAgente(ctx, pasta, true)
      if (!v.contrato && !v.errosDoContrato.length && !juntaPeloGh(comando)) return null
      if (!v.ok) return `The PR was not opened: the project contract must pass first.\n\n${t}`
    }
    if (!juntaPeloGh(comando)) return null
    return podeJuntar(ctx, raiz, repositorio, numeroDoMerge(comando), ramoAtual)
  }
  if (abrePrPeloApp(nome)) {
    const repositorio = `${texto(a.owner)}/${texto(a.repo)}`.toLowerCase()
    const ramo = (texto(a.head) || texto(a.branch)).replace(/^[^:]+:/, '')
    anotaAutor(ctx.db, juntaPeloApp(nome) ? 'asked_to_merge' : 'opened_pr', {
      workspaceId: ctx.agente.workspaceId,
      repositorio,
      agenteId: ctx.agente.id,
      ramo,
      numero: numeroDoPr(a),
    })
    if (juntaPeloApp(nome)) {
      const raiz = verificacoes.raizDoRamo(ctx.agente.id, repositorio, ramo)
      if (!raiz || !verificacoes.passouNoRamo(ctx.agente.id, repositorio, ramo))
        return `The PR was not merged: broto did not see verificar_projeto pass on branch ${ramo || '(no branch)'} of ${repositorio}. Run verificar_projeto in the repository folder, fix whatever fails and try again.`
      return podeJuntar(ctx, raiz, repositorio, numeroDoPr(a), ramo)
    }
    if (!verificacoes.temContrato(repositorio)) return null
    if (ramo && verificacoes.passouNoRamo(ctx.agente.id, repositorio, ramo)) return null
    return `The PR was not opened: ${repositorio} has a project contract (broto.json) and branch ${ramo || '(no branch)'} has not passed it yet. Run verificar_projeto in the repository folder, fix whatever fails and try again.`
  }
  return null
}

export function numerosDeAdr(saida: string) {
  const n: number[] = []
  for (const linha of saida.split('\n')) {
    const nome = linha.trim().split('/').at(-1) ?? ''
    if (nome.endsWith('.md') && /^\d{4}-/.test(nome)) n.push(Number(nome.slice(0, 4)))
  }
  return n
}

export const ORDEM = 2

export const ferramentas: Ferramenta[] = [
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
    titulo: (a) =>
      `Run \`${texto(a.comando).slice(0, 80)}\`${Array.isArray(a.segredos) && a.segredos.length ? ` with ${a.segredos.join(', ')}` : ''}`,
    deFora: () => 'command output',
    async executa(ctx, a) {
      const comando = texto(a.comando)
      const semStash = stashBarrado(comando)
      if (semStash) throw new Error(semStash)
      await anotaPushes(ctx, comando)
      const bloqueio = await portaoAntesDoPr(ctx, 'rodar_comando', a)
      if (bloqueio) return bloqueio
      const r = await rodaNoAgente(ctx, comando, {
        segredos: Array.isArray(a.segredos) ? a.segredos.map(String) : [],
      })
      const corpo = r.saida.slice(0, LIMITE) || '(no output)'
      return `${r.estouro ? `${avisoDeEstouro(r.estouro, r.lim)}\n` : ''}exit code ${r.codigo}\n${corpo}${dicaDeProgramaFaltando(r.codigo, r.saida)}`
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
    titulo: (a) => `Reserve the ADR number: ${texto(a.assunto).slice(0, 60)}`,
    async executa(ctx, a) {
      const pasta = texto(a.pasta) || '.'
      const r = await rodaNoAgente(
        ctx,
        `cd ${quotes(pasta)} && echo "REPO $(git remote get-url origin 2>/dev/null)" && git fetch -q origin 2>/dev/null; ` +
          'for ref in origin/HEAD origin/main origin/master HEAD; do git ls-tree --name-only "$ref" docs/adr/ 2>/dev/null && break; done; ' +
          "gh pr list --state open --limit 50 --json files --jq '.[].files[].path' 2>/dev/null; true",
      )
      const repo =
        /^REPO (.*)$/m
          .exec(r.saida)?.[1]
          ?.trim()
          .replace(/\.git$/, '') || pasta
      const usados = numerosDeAdr(r.saida)
      if (!usados.length && r.codigo !== 0)
        throw new Error(`could not read docs/adr in ${pasta}: ${r.saida.slice(-300)}`)
      const semana = Date.now() - 7 * 24 * 3_600_000
      const reservados = ctx.db
        .eventos(ctx.agente.workspaceId, 2000, { desde: semana, tipo: 'adr.reservado' })
        .filter((ev) => ev.dados?.repo === repo)
        .map((ev) => Number(ev.dados?.numero) || 0)
      const numero = Math.max(0, ...usados, ...reservados) + 1
      const id = String(numero).padStart(4, '0')
      ctx.db.registra({
        workspaceId: ctx.agente.workspaceId,
        tipo: 'adr.reservado',
        atorTipo: 'agent',
        atorId: ctx.agente.id,
        resumo: `${ctx.agente.nome} reserved ADR ${id} (${texto(a.assunto).slice(0, 80)})`,
        dados: { repo, numero, assunto: texto(a.assunto).slice(0, 200), execucaoId: ctx.execucao.id },
      })
      return `Use ADR ${id}: it is reserved for you for 7 days. The highest in use was ${String(Math.max(0, ...usados)).padStart(4, '0')}${reservados.length ? `, and colleagues already reserved up to ${String(Math.max(...reservados)).padStart(4, '0')}` : ''}.`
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
    titulo: (a) => `Check the contract${texto(a.pasta) ? ` of ${texto(a.pasta).slice(0, 60)}` : ''}`,
    deFora: () => 'command output',
    async executa(ctx, a) {
      const { v, texto: t } = await verificaNoAgente(ctx, texto(a.pasta) || '.', a.portoes !== false)
      if (v.contrato || v.errosDoContrato.length || !v.repositorio) return t
      return `${t}${contractNudge(ctx.db, quemDe(ctx), v.repositorio)}`
    },
  },
  verificador.ferramentaVerificarPr({ rodaNoAgente, guardaProva }),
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
    titulo: (a) =>
      `Prepare the copy of ${texto(a.repositorio).slice(0, 60)} on branch ${texto(a.ramo).slice(0, 40)}`,
    deFora: () => 'command output',
    async executa(ctx, a) {
      const repo = texto(a.repositorio).trim()
      const ramo = texto(a.ramo).trim()
      if (!/^[A-Za-z0-9._/-]+$/.test(ramo) || ramo.startsWith('-') || ramo.includes('..'))
        throw new Error('invalid branch name: letters, numbers, dot, hyphen and slash')
      const remoto = /^(https:\/\/|git@)/.test(repo)
      const nome = (
        repositorioDoRemoto(repo) ??
        repo
          .replace(/\.git$/, '')
          .split('/')
          .filter(Boolean)
          .slice(-2)
          .join('/')
      )
        .replace(/[^A-Za-z0-9._-]+/g, '__')
        .toLowerCase()
      if (!nome) throw new Error('I did not recognize the repository')
      const espelho = remoto ? `compartilhada/repos/${nome}` : repo
      const destino = `trabalhos/${ctx.execucao.id.slice(0, 8)}-${ramo.replace(/[^A-Za-z0-9._-]+/g, '-')}`
      const passos = [
        remoto
          ? `if [ -d ${quotes(`${espelho}/.git`)} ]; then git -C ${quotes(espelho)} fetch -q --prune origin; else mkdir -p compartilhada/repos && git clone -q ${quotes(repo)} ${quotes(espelho)}; fi`
          : `git -C ${quotes(espelho)} fetch -q --prune origin`,
        `base=${texto(a.base).trim() ? quotes(texto(a.base).trim()) : `"$(git -C ${quotes(espelho)} symbolic-ref -q --short refs/remotes/origin/HEAD || echo origin/main)"`}`,
        `git -C ${quotes(espelho)} worktree prune`,
        `git -C ${quotes(espelho)} worktree add -q -b ${quotes(ramo)} "$PWD/${destino}" "$base"`,
        `echo "ready: ${destino} (branch ${ramo}, from $base)"`,
      ]
      const r = await rodaNoAgente(ctx, passos.join(' && '), { segundos: 300 })
      if (r.codigo !== 0) throw new Error(r.saida.slice(-1500) || 'could not prepare the copy')
      const origem = remoto
        ? repo
        : (await rodaNoAgente(ctx, `git -C ${quotes(espelho)} remote get-url origin`).catch(() => null))
            ?.saida
      const doRemoto = repositorioDoRemoto(origem ?? '')
      if (doRemoto)
        anotaAutor(ctx.db, 'created_branch', {
          workspaceId: ctx.agente.workspaceId,
          repositorio: doRemoto,
          agenteId: ctx.agente.id,
          ramo,
        })
      const semContrato =
        doRemoto && (await rodaNoAgente(ctx, `test -f ${quotes(`${destino}/broto.json`)}`)).codigo !== 0
      return `${r.saida.trim().split('\n').at(-1)}\nWork in ${destino}. Run verificar_projeto with pasta "${destino}" before the PR.${semContrato ? contractNudge(ctx.db, quemDe(ctx), doRemoto) : ''}`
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
    titulo: (a) => `Remove the copy ${texto(a.pasta).slice(0, 60)}`,
    async executa(ctx, a) {
      const pasta = texto(a.pasta).trim().replace(/\/+$/, '')
      if (!/^trabalhos\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(pasta) || pasta.includes('..'))
        throw new Error('I only remove copies in trabalhos/, one folder at a time and without ..')
      const p = quotes(pasta)
      if (a.forcar !== true) {
        const pendente = await rodaNoAgente(
          ctx,
          `git -C ${p} status --porcelain; if git -C ${p} rev-parse -q --verify @{u} >/dev/null; then git -C ${p} log --oneline @{u}..HEAD; else git -C ${p} log --oneline origin/HEAD..HEAD 2>/dev/null; fi`,
        )
        if (pendente.saida.trim())
          return `The copy has unsaved work (an uncommitted change or an unpushed commit) and was left where it is:\n${pendente.saida.trim().slice(0, 1500)}\nCommit and push, or use forcar if it can be thrown away.`
      }
      const r = await rodaNoAgente(
        ctx,
        `comum="$(git -C ${p} rev-parse --path-format=absolute --git-common-dir)" && git -C "$comum/.." worktree remove --force "$PWD/${pasta}" && git -C "$comum/.." worktree prune`,
      )
      if (r.codigo !== 0) throw new Error(r.saida.slice(-1000))
      return `Copy ${pasta} removed.`
    },
  },
]
