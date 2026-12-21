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
      ? ` O contrato nasceu também com as regras de qualquer base: ${iniciais.map((r) => r.id).join(', ')}` +
        (casos ? `, com ${casos} caso(s) antigo(s) adotados na catraca` : '') +
        '. A pessoa decide no PR se alguma sai.'
      : '') +
    (semProva.length
      ? ` Ficaram de fora por não provarem os exemplos neste git: ${semProva.join(', ')}.`
      : '')
  )
}

export function dicaDeProgramaFaltando(codigo: number, saida: string) {
  if (codigo !== 127) return ''
  const m = /(?:^|\n)(?:sh: (?:line )?(?:\d+: )?)?([\w.+-]+): (?:command )?not found/.exec(saida)
  if (!m) return ''
  const programa = m[1] as string
  const como =
    programa === 'gh'
      ? 'baixe o gh do release oficial (github.com/cli/cli/releases, o .tar.gz linux_amd64 ou linux_arm64, conforme uname -m) e ponha o binário em .ferramentas/bin'
      : programa === 'node' || programa === 'npm' || programa === 'npx'
        ? 'use o bun no lugar (bun install, bun run, bunx), ou baixe o Node oficial (nodejs.org/dist, linux-x64 ou linux-arm64) e ponha a pasta bin dele em .ferramentas/bin'
        : 'instale na sua pasta: npm i -g <pacote> cai em .ferramentas/, e um binário baixado do site oficial vai em .ferramentas/bin'
  return `\n[${programa} não está instalado aqui. Não precisa pedir licença: ${como}. As duas pastas já estão no PATH.]`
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
    anotaAutor(ctx.db, 'conferiu', {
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
      resumo: `${ctx.agente.nome} conferiu o contrato de ${v.repositorio ?? v.raiz}: ${v.ok ? 'passou' : 'não passou'}`,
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
      texto: `${v.ramo} · ${v.sha.slice(0, 7)}\n${v.contrato.regras.length} regras em dia\n${v.portoes.map((p) => `passou  ${p.nome}`).join('\n')}`,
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
  const chamar = 'Deixe o PR pronto, com as provas, e chame a pessoa para juntar.'
  if (!repositorio)
    return `O PR não foi juntado: o remoto não é um repositório do GitHub que o broto consiga conferir. ${chamar}`
  const token = await ctx.credencialGit?.().catch(() => null)
  if (!token)
    return `O PR não foi juntado: sem o GitHub ligado ao time, o broto não lê o contrato do remoto. ${chamar}`
  const remoto = await lerRemoto({
    repositorio,
    token,
    numero,
    ramo,
    ...(ctx.rede ? { rede: ctx.rede } : {}),
  })
  if (!remoto.ok) return `O PR não foi juntado: ${remoto.motivo}. ${chamar}`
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
    return `O PR não foi juntado: ${r.motivos.join('; ')}. ${chamar} O nível de confiança (${NOMES_DOS_NIVEIS[nivel]}) só muda no broto.json do ramo principal, por uma pessoa.`
  if (remoto.pr.base !== remoto.principal)
    return `O PR não foi juntado: ele vai para ${remoto.pr.base}, não para ${remoto.principal}. ${chamar}`
  const sensiveis = [...new Set(remoto.pr.arquivos.filter((a) => arquivoDeConfianca(a, principal)))]
  if (sensiveis.length)
    return `O PR não foi juntado: ele altera o que define a confiança do projeto (${sensiveis.slice(0, 5).join(', ')}). Quem altera o contrato não o aprova. ${chamar}`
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
      anotaAutor(ctx.db, juntaPeloGh(comando) ? 'pediu_juntar' : 'abriu_pr', {
        workspaceId: ctx.agente.workspaceId,
        repositorio,
        agenteId: ctx.agente.id,
        ramo: ramoAtual,
        numero: numeroDoMerge(comando),
      })
    if (!verificacoes.passouNoCommit(ctx.agente.id, raiz, sha)) {
      const { v, texto: t } = await verificaNoAgente(ctx, pasta, true)
      if (!v.contrato && !v.errosDoContrato.length && !juntaPeloGh(comando)) return null
      if (!v.ok) return `O PR não foi aberto: o contrato do projeto precisa passar antes.\n\n${t}`
    }
    if (!juntaPeloGh(comando)) return null
    return podeJuntar(ctx, raiz, repositorio, numeroDoMerge(comando), ramoAtual)
  }
  if (abrePrPeloApp(nome)) {
    const repositorio = `${texto(a.owner)}/${texto(a.repo)}`.toLowerCase()
    const ramo = (texto(a.head) || texto(a.branch)).replace(/^[^:]+:/, '')
    anotaAutor(ctx.db, juntaPeloApp(nome) ? 'pediu_juntar' : 'abriu_pr', {
      workspaceId: ctx.agente.workspaceId,
      repositorio,
      agenteId: ctx.agente.id,
      ramo,
      numero: numeroDoPr(a),
    })
    if (juntaPeloApp(nome)) {
      const raiz = verificacoes.raizDoRamo(ctx.agente.id, repositorio, ramo)
      if (!raiz || !verificacoes.passouNoRamo(ctx.agente.id, repositorio, ramo))
        return `O PR não foi juntado: o broto não viu o verificar_projeto passar no ramo ${ramo || '(sem ramo)'} de ${repositorio}. Rode verificar_projeto na pasta do repositório, corrija o que falhar e tente de novo.`
      return podeJuntar(ctx, raiz, repositorio, numeroDoPr(a), ramo)
    }
    if (!verificacoes.temContrato(repositorio)) return null
    if (ramo && verificacoes.passouNoRamo(ctx.agente.id, repositorio, ramo)) return null
    return `O PR não foi aberto: ${repositorio} tem contrato do projeto (broto.json) e o ramo ${ramo || '(sem ramo)'} ainda não passou nele. Rode verificar_projeto na pasta do repositório, corrija o que falhar e tente de novo.`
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
      'Roda um comando de terminal (bash) na sua pasta, com limite de tempo (60 s por padrão) e de saída; passou do limite, o comando é encerrado. Com segredos, as chaves do cofre entram como variáveis de ambiente (você não vê os valores). ' +
      'git e gh no github.com já entram com o GitHub ligado ao time, quando você escreve no app GitHub: clone, branch, commit, push e gh pr funcionam sem chave no cofre.',
    parametros: obj(
      {
        comando: str('o comando'),
        segredos: {
          type: 'array',
          items: { type: 'string' },
          description: 'nomes de chaves do cofre, como GITHUB_TOKEN',
        },
      },
      ['comando'],
    ),
    risco: () => 'alto',
    titulo: (a) =>
      `Rodar \`${texto(a.comando).slice(0, 80)}\`${Array.isArray(a.segredos) && a.segredos.length ? ` com ${a.segredos.join(', ')}` : ''}`,
    deFora: () => 'saída de comando',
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
      const corpo = r.saida.slice(0, LIMITE) || '(sem saída)'
      return `${r.estouro ? `${avisoDeEstouro(r.estouro, r.lim)}\n` : ''}código de saída ${r.codigo}\n${corpo}${dicaDeProgramaFaltando(r.codigo, r.saida)}`
    },
  },
  {
    nome: 'reservar_adr',
    grupo: 'comandos',
    nivel: 'escrever',
    descricao:
      'Reserva o número do próximo ADR de um repositório, para você e por 7 dias: olha docs/adr na main, nos PRs abertos e as reservas dos colegas. ' +
      'Use antes de criar o arquivo do ADR; nunca chute o próximo número, porque vários agentes escolhiam o mesmo ao mesmo tempo.',
    parametros: obj(
      {
        pasta: str('a pasta do repositório dentro da sua; padrão: a sua pasta'),
        assunto: str('o assunto do ADR, curto'),
      },
      ['assunto'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Reservar o número do ADR: ${texto(a.assunto).slice(0, 60)}`,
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
        throw new Error(`não consegui ler docs/adr em ${pasta}: ${r.saida.slice(-300)}`)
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
        resumo: `${ctx.agente.nome} reservou o ADR ${id} (${texto(a.assunto).slice(0, 80)})`,
        dados: { repo, numero, assunto: texto(a.assunto).slice(0, 200), execucaoId: ctx.execucao.id },
      })
      return `Use o ADR ${id}: está reservado para você por 7 dias. O maior em uso era ${String(Math.max(0, ...usados)).padStart(4, '0')}${reservados.length ? `, e os colegas já reservaram até ${String(Math.max(...reservados)).padStart(4, '0')}` : ''}.`
    },
  },
  {
    nome: 'verificar_projeto',
    grupo: 'comandos',
    nivel: 'escrever',
    descricao:
      'Confere o contrato do projeto (broto.json na raiz do repositório): as regras com a catraca e os portões (lint, tipos, testes...). ' +
      'Rode antes de dizer que terminou e antes de abrir PR: o PR só sai com o contrato passando no commit. Falhou? Corrija a causa e rode de novo; ' +
      'nunca desligue a checagem nem contorne a regra. Depois de 3 falhas no mesmo trabalho, pare e chame a pessoa.',
    parametros: obj(
      {
        pasta: str('a pasta do repositório dentro da sua; padrão: a sua pasta'),
        portoes: { type: 'boolean', description: 'rodar também os portões; padrão sim' },
      },
      [],
    ),
    risco: () => 'alto',
    titulo: (a) => `Conferir o contrato${texto(a.pasta) ? ` de ${texto(a.pasta).slice(0, 60)}` : ''}`,
    deFora: () => 'saída de comando',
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
      'Transforma uma correção numa regra do contrato do projeto (broto.json): um padrão proibido, conferido com git grep -E, ou um limite de linhas por arquivo, com a mensagem de como corrigir. ' +
      'Os casos que já existem entram na catraca e só podem cair; arquivo novo começa do zero. Sem broto.json, cria um com as regras de qualquer base. ' +
      'Use quando a pessoa corrigir algo que dá para conferir sempre; correção de um caso só não vira regra. ' +
      'Os exemplos provam a regra no mesmo git antes de gravar.',
    parametros: obj(
      {
        pasta: str('a pasta do repositório dentro da sua; padrão: a sua pasta'),
        id: str('nome curto em minúsculas com hífen, como "sem-timer-zero"'),
        padrao: str('expressão regular estendida do git grep -E (evite \\b); sem ela no tipo linhas'),
        arquivos: {
          type: 'array',
          items: { type: 'string' },
          description: 'pathspecs do git, como "src/*.ts" e ":!*.test.ts"',
        },
        mensagem: str('como corrigir, para quem quebrar a regra'),
        tipo: {
          type: 'string',
          enum: ['conteudo', 'arquivo', 'linhas'],
          description: 'arquivo: o padrão confere o caminho; linhas: arquivo acima do limite',
        },
        limite: { type: 'integer', description: 'no tipo linhas, o máximo de linhas por arquivo' },
        exemplos: {
          type: 'object',
          description:
            'casa: linhas (caminhos no tipo arquivo, números de linhas no tipo linhas) que ela pega; naoCasa: o que deixa passar',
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
    titulo: (a) => `Adicionar a regra ${texto(a.id).slice(0, 40)} ao contrato`,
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
      if (raizR.codigo !== 0) throw new Error(`${pasta} não é um repositório git`)
      const naRaiz = `cd ${aspas(raizR.saida.trim())} && `
      const lido = await rodaNoAgente(ctx, `${naRaiz}cat broto.json 2>/dev/null`)
      let atual: unknown = null
      if (lido.codigo === 0 && lido.saida.trim()) {
        try {
          atual = JSON.parse(lido.saida)
        } catch {
          throw new Error('o broto.json do repositório não é JSON válido; corrija antes')
        }
      }
      const antes = atual ? validaContrato(atual) : null
      if (antes && !antes.ok) throw new Error(`o broto.json já está inválido: ${antes.erros.join('; ')}`)
      const raiz = raizR.saida.trim()
      const rodar = (c: string, segundos?: number) => rodaNoAgente(ctx, c, segundos ? { segundos } : {})
      const nascem = antes ? { regras: [], semProva: [] } : await regrasQueNascem(rodar, raiz)
      const base = antes?.ok ? antes.contrato : { versao: 1 as const, portoes: [], regras: nascem.regras }
      const v = validaContrato(comRegra(base, regra))
      if (!v.ok) throw new Error(v.erros.join('; '))
      const contrato = v.contrato
      const prova = await rodaNoAgente(ctx, comandoDaProva(regra), { segundos: 60 })
      const falhas = falhasDaProva(regra, prova.saida)
      if (falhas.length) throw new Error(`a regra não prova o que diz: ${falhas.join('; ')}`)
      const iniciais = nascem.regras.filter((r) => r.id !== regra.id)
      const achados = await achadosDasRegras(rodar, raiz, [regra, ...iniciais])
      const contagem = contaAchados([regra, ...iniciais], achados)
      const porArquivo = contagem[regra.id] ?? {}
      const caminhoCatraca = contrato.catraca ?? CATRACA_PADRAO
      const lidaCatraca = await rodaNoAgente(ctx, `${naRaiz}cat ${aspas(caminhoCatraca)} 2>/dev/null`)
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
        throw new Error(`não consegui gravar o contrato: ${g1.saida || g2.saida}`)
      const total = achados.filter((x) => x.regra === regra.id).length
      const linhas = Object.values(porArquivo).reduce((x, n) => x + n, 0)
      return (
        `Regra ${regra.id} no contrato${antes ? '' : ' (o projeto ganhou um broto.json)'}. ` +
        (!total
          ? 'Nenhum caso hoje: a partir de agora, qualquer caso novo barra o PR.'
          : regra.tipo === 'linhas'
            ? `Já havia ${total} arquivo(s) acima de ${regra.limite} linhas, com ${linhas} linhas na catraca: eles não podem crescer, e quem os diminui desce a catraca.`
            : `Já havia ${total} caso(s) em ${Object.keys(porArquivo).length} arquivo(s); eles entraram na catraca e só podem cair. Corrija os que der e desça a catraca.`) +
        textoDasIniciais(iniciais, contagem, nascem.semProva) +
        ' Rode verificar_projeto e mande broto.json e a catraca no PR.'
      )
    },
  },
  {
    nome: 'preparar_copia',
    grupo: 'comandos',
    nivel: 'escrever',
    descricao:
      'Prepara a sua cópia de trabalho de um repositório: um clone compartilhado em compartilhada/repos (feito uma vez, depois só atualizado) ' +
      'e uma cópia só sua (git worktree) num ramo novo, em trabalhos/. Cada trabalho tem a sua cópia, e vários agentes mexem no mesmo repositório sem pisar um no outro. ' +
      'Use sempre que for mudar código. Ao terminar e depois do PR, remova com remover_copia.',
    parametros: obj(
      {
        repositorio: str('endereço do repositório (https ou git@) ou pasta de um clone que já existe'),
        ramo: str('nome do ramo novo, como feat/arrastar-cartoes'),
        base: str('de onde o ramo sai; padrão: o ramo principal do remoto'),
      },
      ['repositorio', 'ramo'],
    ),
    risco: () => 'alto',
    titulo: (a) =>
      `Preparar a cópia de ${texto(a.repositorio).slice(0, 60)} no ramo ${texto(a.ramo).slice(0, 40)}`,
    deFora: () => 'saída de comando',
    async executa(ctx, a) {
      const repo = texto(a.repositorio).trim()
      const ramo = texto(a.ramo).trim()
      if (!/^[A-Za-z0-9._/-]+$/.test(ramo) || ramo.startsWith('-') || ramo.includes('..'))
        throw new Error('nome de ramo inválido: letras, números, ponto, hífen e barra')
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
      if (!nome) throw new Error('não reconheci o repositório')
      const espelho = remoto ? `compartilhada/repos/${nome}` : repo
      const destino = `trabalhos/${ctx.execucao.id.slice(0, 8)}-${ramo.replace(/[^A-Za-z0-9._-]+/g, '-')}`
      const passos = [
        remoto
          ? `if [ -d ${aspas(`${espelho}/.git`)} ]; then git -C ${aspas(espelho)} fetch -q --prune origin; else mkdir -p compartilhada/repos && git clone -q ${aspas(repo)} ${aspas(espelho)}; fi`
          : `git -C ${aspas(espelho)} fetch -q --prune origin`,
        `base=${texto(a.base).trim() ? aspas(texto(a.base).trim()) : `"$(git -C ${aspas(espelho)} symbolic-ref -q --short refs/remotes/origin/HEAD || echo origin/main)"`}`,
        `git -C ${aspas(espelho)} worktree prune`,
        `git -C ${aspas(espelho)} worktree add -q -b ${aspas(ramo)} "$PWD/${destino}" "$base"`,
        `echo "pronto: ${destino} (ramo ${ramo}, de $base)"`,
      ]
      const r = await rodaNoAgente(ctx, passos.join(' && '), { segundos: 300 })
      if (r.codigo !== 0) throw new Error(r.saida.slice(-1500) || 'não consegui preparar a cópia')
      const origem = remoto
        ? repo
        : (await rodaNoAgente(ctx, `git -C ${aspas(espelho)} remote get-url origin`).catch(() => null))?.saida
      const doRemoto = repositorioDoRemoto(origem ?? '')
      if (doRemoto)
        anotaAutor(ctx.db, 'criou_ramo', {
          workspaceId: ctx.agente.workspaceId,
          repositorio: doRemoto,
          agenteId: ctx.agente.id,
          ramo,
        })
      return `${r.saida.trim().split('\n').at(-1)}\nTrabalhe em ${destino}. Rode verificar_projeto com pasta "${destino}" antes do PR.`
    },
  },
  {
    nome: 'remover_copia',
    grupo: 'comandos',
    nivel: 'escrever',
    descricao:
      'Remove uma cópia de trabalho feita com preparar_copia, depois do PR. Recusa se houver mudança sem commit ou commit sem push, a menos que forcar seja verdadeiro.',
    parametros: obj(
      {
        pasta: str('a pasta da cópia, como trabalhos/ab12cd34-feat-x'),
        forcar: { type: 'boolean', description: 'remover mesmo com trabalho não salvo' },
      },
      ['pasta'],
    ),
    risco: () => 'alto',
    titulo: (a) => `Remover a cópia ${texto(a.pasta).slice(0, 60)}`,
    async executa(ctx, a) {
      const pasta = texto(a.pasta).trim().replace(/\/+$/, '')
      if (!/^trabalhos\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(pasta) || pasta.includes('..'))
        throw new Error('só removo cópias em trabalhos/, uma pasta por vez e sem ..')
      const p = aspas(pasta)
      if (a.forcar !== true) {
        const pendente = await rodaNoAgente(
          ctx,
          `git -C ${p} status --porcelain; if git -C ${p} rev-parse -q --verify @{u} >/dev/null; then git -C ${p} log --oneline @{u}..HEAD; else git -C ${p} log --oneline origin/HEAD..HEAD 2>/dev/null; fi`,
        )
        if (pendente.saida.trim())
          return `A cópia tem trabalho não salvo (mudança sem commit ou commit sem push) e ficou onde está:\n${pendente.saida.trim().slice(0, 1500)}\nFaça commit e push, ou use forcar se pode jogar fora.`
      }
      const r = await rodaNoAgente(
        ctx,
        `comum="$(git -C ${p} rev-parse --path-format=absolute --git-common-dir)" && git -C "$comum/.." worktree remove --force "$PWD/${pasta}" && git -C "$comum/.." worktree prune`,
      )
      if (r.codigo !== 0) throw new Error(r.saida.slice(-1000))
      return `Cópia ${pasta} removida.`
    },
  },
]
