import {
  arquivoDeConfianca,
  aspas,
  CATRACA_PADRAO,
  type Catraca,
  comandoDaProva,
  comRegra,
  contaAchados,
  type ExemplosDaRegra,
  type ExemplosDeLinhas,
  falhasDaProva,
  NOMES_DOS_NIVEIS,
  prontidao,
  type RegraContrato,
  validaContrato,
} from '@broto/tipos/contrato'
import { acionaVerificador } from '../acionaVerificador'
import { anotaAutor } from '../autoriaPr'
import { avisoDeEstouro } from '../comando'
import {
  abrePrPeloApp,
  abrePrPeloGh,
  achadosDasRegras,
  juntaPeloApp,
  juntaPeloGh,
  pastaDoComando,
  regrasQueNascem,
  repositorioDoRemoto,
  textoDaVerificacao,
  verificacoes,
  verificaProjeto,
} from '../contratoProjeto'
import { stashBarrado } from '../freio'
import { leArquivoInteiro } from '../leArquivoInteiro'
import { anotaPushes } from '../pushDoAgente'
import { lerRemoto } from '../remotoGithub'
import * as verificador from '../verificarPr'
import { type Contexto, type Ferramenta, guardaProva, LIMITE, obj, rodaNoAgente, str, texto } from './comum'

const listaDeTextos = (v: unknown) => (Array.isArray(v) ? v.map(String) : [])

const exemplosDeLinhas = (v: unknown): ExemplosDeLinhas => {
  const e = exemplosDoPedido(v)
  return { casa: e.casa.map(Number), naoCasa: e.naoCasa.map(Number) }
}

const exemplosDoPedido = (v: unknown): ExemplosDaRegra => {
  const b = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  return { casa: listaDeTextos(b.casa), naoCasa: listaDeTextos(b.naoCasa) }
}

function textoDasIniciais(iniciais: RegraContrato[], contagem: Catraca, semProva: string[]) {
  if (!iniciais.length && !semProva.length) return ''
  const casos = iniciais.reduce(
    (s, r) => s + Object.values(contagem[r.id] ?? {}).reduce((x, n) => x + n, 0),
    0,
  )
  return (
    (iniciais.length
      ? ` The contract was also born with the rules for any codebase: ${iniciais.map((r) => r.id).join(', ')}` +
        (casos ? `, with ${casos} old case(s) adopted into the ratchet` : '') +
        '. The person decides in the PR whether any of them goes.'
      : '') +
    (semProva.length ? ` Left out for not proving the examples in this git: ${semProva.join(', ')}.` : '')
  )
}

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
      atorTipo: 'agente',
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
  const r = prontidao(nivel, principal, { ...remoto.historico, verificacoes: recentes }, temProva)
  if (!r.pode)
    return `The PR was not merged: ${r.motivos.join('; ')}. ${chamar} The trust level (${NOMES_DOS_NIVEIS[nivel]}) only changes in the broto.json of the main branch, by a person.`
  if (remoto.pr.base !== remoto.principal)
    return `The PR was not merged: it goes to ${remoto.pr.base}, not to ${remoto.principal}. ${chamar}`
  const sensiveis = [...new Set(remoto.pr.arquivos.filter((a) => arquivoDeConfianca(a, principal)))]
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
      `cd ${aspas(pasta)} && git rev-parse --show-toplevel HEAD && git rev-parse --abbrev-ref HEAD && (git remote get-url origin 2>/dev/null || echo)`,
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
    risco: () => 'alto',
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
    risco: () => 'baixo',
    titulo: (a) => `Reserve the ADR number: ${texto(a.assunto).slice(0, 60)}`,
    async executa(ctx, a) {
      const pasta = texto(a.pasta) || '.'
      const r = await rodaNoAgente(
        ctx,
        `cd ${aspas(pasta)} && echo "REPO $(git remote get-url origin 2>/dev/null)" && git fetch -q origin 2>/dev/null; ` +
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
        atorTipo: 'agente',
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
    risco: () => 'alto',
    titulo: (a) => `Check the contract${texto(a.pasta) ? ` of ${texto(a.pasta).slice(0, 60)}` : ''}`,
    deFora: () => 'command output',
    async executa(ctx, a) {
      const { texto: t } = await verificaNoAgente(ctx, texto(a.pasta) || '.', a.portoes !== false)
      return t
    },
  },
  verificador.ferramentaVerificarPr({ rodaNoAgente, guardaProva }),
  {
    nome: 'adicionar_regra',
    grupo: 'comandos',
    nivel: 'escrever',
    descricao:
      'Turns a correction into a rule of the project contract (broto.json): a forbidden pattern, checked with git grep -E, or a line limit per file, with the message on how to fix it. ' +
      'The cases that already exist go into the ratchet and can only go down; a new file starts from zero. Without broto.json, it creates one with the rules for any codebase. ' +
      'Use it when the person corrects something that can always be checked; a correction of a single case does not become a rule. ' +
      'The examples prove the rule in the same git before saving.',
    parametros: obj(
      {
        pasta: str('the repository folder inside yours; default: your folder'),
        id: str('short lowercase name with hyphens, like "no-zero-timer"'),
        padrao: str('extended regular expression for git grep -E (avoid \\b); omit it for the linhas type'),
        arquivos: {
          type: 'array',
          items: { type: 'string' },
          description: 'git pathspecs, like "src/*.ts" and ":!*.test.ts"',
        },
        mensagem: str('how to fix it, for whoever breaks the rule'),
        tipo: {
          type: 'string',
          enum: ['conteudo', 'arquivo', 'linhas'],
          description: 'arquivo: the pattern checks the path; linhas: file above the limit',
        },
        limite: { type: 'integer', description: 'for the linhas type, the maximum lines per file' },
        exemplos: {
          type: 'object',
          description:
            'casa: lines (paths for the arquivo type, line numbers for the linhas type) that it catches; naoCasa: what it lets through',
          properties: {
            casa: { type: 'array', items: { type: 'string' } },
            naoCasa: { type: 'array', items: { type: 'string' } },
          },
          required: ['casa', 'naoCasa'],
        },
      },
      ['id', 'arquivos', 'mensagem', 'exemplos'],
    ),
    risco: () => 'alto',
    titulo: (a) => `Add the rule ${texto(a.id).slice(0, 40)} to the contract`,
    async executa(ctx, a) {
      const pasta = texto(a.pasta) || '.'
      const comum = {
        id: texto(a.id).trim(),
        arquivos: Array.isArray(a.arquivos) ? a.arquivos.map(String) : [],
        mensagem: texto(a.mensagem).trim(),
      }
      const regra: RegraContrato =
        a.tipo === 'linhas'
          ? { ...comum, tipo: 'linhas', limite: Number(a.limite), exemplos: exemplosDeLinhas(a.exemplos) }
          : {
              ...comum,
              padrao: texto(a.padrao),
              ...(a.tipo === 'arquivo' ? { tipo: 'arquivo' as const } : {}),
              exemplos: exemplosDoPedido(a.exemplos),
            }
      const raizR = await rodaNoAgente(ctx, `cd ${aspas(pasta)} && git rev-parse --show-toplevel`)
      if (raizR.codigo !== 0) throw new Error(`${pasta} is not a git repository`)
      const naRaiz = `cd ${aspas(raizR.saida.trim())} && `
      const lido = await leArquivoInteiro((c) => rodaNoAgente(ctx, c), naRaiz, 'broto.json')
      let atual: unknown = null
      if (lido.codigo === 0 && lido.saida.trim()) {
        try {
          atual = JSON.parse(lido.saida)
        } catch {
          throw new Error('the repository broto.json is not valid JSON; fix it first')
        }
      }
      const antes = atual ? validaContrato(atual) : null
      if (antes && !antes.ok) throw new Error(`broto.json is already invalid: ${antes.erros.join('; ')}`)
      const raiz = raizR.saida.trim()
      const rodar = (c: string, segundos?: number) => rodaNoAgente(ctx, c, segundos ? { segundos } : {})
      const nascem = antes ? { regras: [], semProva: [] } : await regrasQueNascem(rodar, raiz)
      const base = antes?.ok ? antes.contrato : { versao: 1 as const, portoes: [], regras: nascem.regras }
      const v = validaContrato(comRegra(base, regra))
      if (!v.ok) throw new Error(v.erros.join('; '))
      const contrato = v.contrato
      const prova = await rodaNoAgente(ctx, comandoDaProva(regra), { segundos: 60 })
      const falhas = falhasDaProva(regra, prova.saida)
      if (falhas.length) throw new Error(`the rule does not prove what it says: ${falhas.join('; ')}`)
      const iniciais = nascem.regras.filter((r) => r.id !== regra.id)
      const achados = await achadosDasRegras(rodar, raiz, [regra, ...iniciais])
      const contagem = contaAchados([regra, ...iniciais], achados)
      const porArquivo = contagem[regra.id] ?? {}
      const caminhoCatraca = contrato.catraca ?? CATRACA_PADRAO
      const lidaCatraca = await leArquivoInteiro((c) => rodaNoAgente(ctx, c), naRaiz, aspas(caminhoCatraca))
      let catraca: Catraca = {}
      try {
        if (lidaCatraca.codigo === 0 && lidaCatraca.saida.trim())
          catraca = JSON.parse(lidaCatraca.saida) as Catraca
      } catch {
        catraca = {}
      }
      for (const [id, n] of Object.entries(contagem))
        catraca[id] = Object.fromEntries(Object.entries(n).sort(([x], [y]) => x.localeCompare(y)))
      const grava = (caminho: string, conteudo: string) =>
        rodaNoAgente(
          ctx,
          `${naRaiz}mkdir -p "$(dirname ${aspas(caminho)})" && printf %s ${aspas(Buffer.from(conteudo).toString('base64'))} | base64 -d > ${aspas(caminho)}`,
        )
      const g1 = await grava('broto.json', `${JSON.stringify(contrato, null, 2)}\n`)
      const g2 = await grava(caminhoCatraca, `${JSON.stringify(catraca, null, 2)}\n`)
      if (g1.codigo !== 0 || g2.codigo !== 0)
        throw new Error(`could not save the contract: ${g1.saida || g2.saida}`)
      const total = achados.filter((x) => x.regra === regra.id).length
      const linhas = Object.values(porArquivo).reduce((x, n) => x + n, 0)
      return (
        `Rule ${regra.id} in the contract${antes ? '' : ' (the project got a broto.json)'}. ` +
        (!total
          ? 'No cases today: from now on, any new case blocks the PR.'
          : regra.tipo === 'linhas'
            ? `There were already ${total} file(s) above ${regra.limite} lines, with ${linhas} lines in the ratchet: they cannot grow, and whoever shrinks them lowers the ratchet.`
            : `There were already ${total} case(s) in ${Object.keys(porArquivo).length} file(s); they went into the ratchet and can only go down. Fix the ones you can and lower the ratchet.`) +
        textoDasIniciais(iniciais, contagem, nascem.semProva) +
        ' Run verificar_projeto and send broto.json and the ratchet in the PR.'
      )
    },
  },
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
    risco: () => 'alto',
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
          ? `if [ -d ${aspas(`${espelho}/.git`)} ]; then git -C ${aspas(espelho)} fetch -q --prune origin; else mkdir -p compartilhada/repos && git clone -q ${aspas(repo)} ${aspas(espelho)}; fi`
          : `git -C ${aspas(espelho)} fetch -q --prune origin`,
        `base=${texto(a.base).trim() ? aspas(texto(a.base).trim()) : `"$(git -C ${aspas(espelho)} symbolic-ref -q --short refs/remotes/origin/HEAD || echo origin/main)"`}`,
        `git -C ${aspas(espelho)} worktree prune`,
        `git -C ${aspas(espelho)} worktree add -q -b ${aspas(ramo)} "$PWD/${destino}" "$base"`,
        `echo "ready: ${destino} (branch ${ramo}, from $base)"`,
      ]
      const r = await rodaNoAgente(ctx, passos.join(' && '), { segundos: 300 })
      if (r.codigo !== 0) throw new Error(r.saida.slice(-1500) || 'could not prepare the copy')
      const origem = remoto
        ? repo
        : (await rodaNoAgente(ctx, `git -C ${aspas(espelho)} remote get-url origin`).catch(() => null))?.saida
      const doRemoto = repositorioDoRemoto(origem ?? '')
      if (doRemoto)
        anotaAutor(ctx.db, 'created_branch', {
          workspaceId: ctx.agente.workspaceId,
          repositorio: doRemoto,
          agenteId: ctx.agente.id,
          ramo,
        })
      return `${r.saida.trim().split('\n').at(-1)}\nWork in ${destino}. Run verificar_projeto with pasta "${destino}" before the PR.`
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
    risco: () => 'alto',
    titulo: (a) => `Remove the copy ${texto(a.pasta).slice(0, 60)}`,
    async executa(ctx, a) {
      const pasta = texto(a.pasta).trim().replace(/\/+$/, '')
      if (!/^trabalhos\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(pasta) || pasta.includes('..'))
        throw new Error('I only remove copies in trabalhos/, one folder at a time and without ..')
      const p = aspas(pasta)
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
