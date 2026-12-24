import {
  type ContractFinding,
  type ContractRule,
  contractWithRule,
  countFindings,
  DEFAULT_RATCHET,
  type LineExamples,
  type ProjectContract,
  proofCommand,
  proofFailures,
  quotes,
  type Ratchet,
  type RuleExamples,
  validateContract,
} from '@broto/tipos/contract'
import { initialRules } from '@broto/tipos/initialContract'
import { PACK_IDS, type PackId, packsFor, type RulePack, type Stack, usesReact } from '@broto/tipos/rulePacks'
import { quemDe, recordProposed } from '../contractNudge'
import { achadosDasRegras, linguagensDaRaiz, regrasProvadas, repositorioDoRemoto } from '../contratoProjeto'
import { leArquivoInteiro } from '../leArquivoInteiro'
import { type GateProposal, gatesText, proposeGates, readProjectFiles } from '../projectGates'
import { type Contexto, type Ferramenta, obj, rodaNoAgente, str, texto } from './comum'

const listaDeTextos = (v: unknown) => (Array.isArray(v) ? v.map(String) : [])

const exemplosDoPedido = (v: unknown): RuleExamples => {
  const b = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  return { casa: listaDeTextos(b.casa), naoCasa: listaDeTextos(b.naoCasa) }
}

const exemplosDeLinhas = (v: unknown): LineExamples => {
  const e = exemplosDoPedido(v)
  return { casa: e.casa.map(Number), naoCasa: e.naoCasa.map(Number) }
}

function textoDasIniciais(iniciais: ContractRule[], contagem: Ratchet, semProva: string[]) {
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

const rodarNo = (ctx: Contexto) => (c: string, segundos?: number) =>
  rodaNoAgente(ctx, c, segundos ? { segundos } : {})

async function leContrato(ctx: Contexto, pasta: string) {
  const raizR = await rodaNoAgente(ctx, `cd ${quotes(pasta)} && git rev-parse --show-toplevel`)
  if (raizR.codigo !== 0) throw new Error(`${pasta} is not a git repository`)
  const raiz = raizR.saida.trim()
  const naRaiz = `cd ${quotes(raiz)} && `
  const lido = await leArquivoInteiro((c) => rodaNoAgente(ctx, c), naRaiz, 'broto.json')
  if (lido.codigo !== 0 || !lido.saida.trim()) return { raiz, naRaiz, atual: null }
  let bruto: unknown
  try {
    bruto = JSON.parse(lido.saida)
  } catch {
    throw new Error('the repository broto.json is not valid JSON; fix it first')
  }
  const v = validateContract(bruto)
  if (!v.ok) throw new Error(`broto.json is already invalid: ${v.erros.join('; ')}`)
  return { raiz, naRaiz, atual: v.contrato }
}

async function leCatraca(ctx: Contexto, naRaiz: string, caminho: string): Promise<Ratchet> {
  const lida = await leArquivoInteiro((c) => rodaNoAgente(ctx, c), naRaiz, quotes(caminho))
  try {
    if (lida.codigo === 0 && lida.saida.trim()) return JSON.parse(lida.saida) as Ratchet
  } catch {
    return {}
  }
  return {}
}

async function grava(ctx: Contexto, naRaiz: string, arquivos: [string, unknown][]) {
  for (const [caminho, valor] of arquivos) {
    const conteudo = `${JSON.stringify(valor, null, 2)}\n`
    const r = await rodaNoAgente(
      ctx,
      `${naRaiz}mkdir -p "$(dirname ${quotes(caminho)})" && printf %s ${quotes(Buffer.from(conteudo).toString('base64'))} | base64 -d > ${quotes(caminho)}`,
    )
    if (r.codigo !== 0) throw new Error(`could not save the contract: ${r.saida}`)
  }
}

function adotaNaCatraca(catraca: Ratchet, contagem: Ratchet) {
  for (const [id, n] of Object.entries(contagem))
    catraca[id] = Object.fromEntries(Object.entries(n).sort(([x], [y]) => x.localeCompare(y)))
  return catraca
}

async function pilha(ctx: Contexto, raiz: string): Promise<Stack> {
  const rodar = rodarNo(ctx)
  const pkg = (await readProjectFiles(rodar, raiz)).get('package.json')
  return { linguagens: await linguagensDaRaiz(rodar, raiz), react: pkg !== undefined && usesReact(pkg) }
}

function escolhePacotes(cabem: RulePack[], pedidos: PackId[] | null, jaTem: string[]) {
  const livres = cabem.filter((p) => !jaTem.includes(p.rule.id))
  const liga = (p: RulePack) => (pedidos ? pedidos.includes(p.id) : p.byDefault)
  return { ligados: livres.filter(liga), oferecidos: livres.filter((p) => !liga(p)) }
}

const pacotesPedidos = (v: unknown): PackId[] | null =>
  Array.isArray(v) ? PACK_IDS.filter((id) => v.map(String).includes(id)) : null

async function nasce(ctx: Contexto, raiz: string, pedidos: PackId[] | null = null) {
  const rodar = rodarNo(ctx)
  const stack = await pilha(ctx, raiz)
  const { ligados, oferecidos } = escolhePacotes(packsFor(stack), pedidos, [])
  const provadas = await regrasProvadas(rodar, [
    ...initialRules(stack.linguagens),
    ...ligados.map((p) => p.rule),
  ])
  return { ...provadas, oferecidos, portoes: await proposeGates(rodar, raiz) }
}

const contaSo = (regras: ContractRule[], achados: ContractFinding[]) =>
  countFindings(
    regras,
    achados.filter((x) => regras.some((r) => r.id === x.regra)),
  )

function textoDosOferecidos(oferecidos: RulePack[], contagem: Ratchet) {
  if (!oferecidos.length) return ''
  const casos = (p: RulePack) => Object.values(contagem[p.rule.id] ?? {}).reduce((x, n) => x + n, 0)
  return (
    ` Optional rule pack(s) that fit this stack, not added: ${oferecidos.map((p) => `${p.id} (rule ${p.rule.id}, ${casos(p)} case(s) today that the ratchet would adopt)`).join('; ')}. ` +
    `List them in the PR description so the person can choose; to add one, run propose_contract with packs ${JSON.stringify(oferecidos.map((p) => p.id))} on the same branch.`
  )
}

const textoDosPortoes = (p: GateProposal) => ` ${gatesText(p)}`

const adicionarRegra: Ferramenta = {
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
  risco: () => 'high',
  titulo: (a) => `Add the rule ${texto(a.id).slice(0, 40)} to the contract`,
  async executa(ctx, a) {
    const pasta = texto(a.pasta) || '.'
    const comum = {
      id: texto(a.id).trim(),
      arquivos: Array.isArray(a.arquivos) ? a.arquivos.map(String) : [],
      mensagem: texto(a.mensagem).trim(),
    }
    const regra: ContractRule =
      a.tipo === 'linhas'
        ? { ...comum, tipo: 'linhas', limite: Number(a.limite), exemplos: exemplosDeLinhas(a.exemplos) }
        : {
            ...comum,
            padrao: texto(a.padrao),
            ...(a.tipo === 'arquivo' ? { tipo: 'arquivo' as const } : {}),
            exemplos: exemplosDoPedido(a.exemplos),
          }
    const { raiz, naRaiz, atual } = await leContrato(ctx, pasta)
    const previa = validateContract(contractWithRule(atual, regra))
    if (!previa.ok) throw new Error(previa.erros.join('; '))
    const prova = await rodaNoAgente(ctx, proofCommand(regra), { segundos: 60 })
    const falhas = proofFailures(regra, prova.saida)
    if (falhas.length) throw new Error(`the rule does not prove what it says: ${falhas.join('; ')}`)
    const nascem = atual ? null : await nasce(ctx, raiz)
    const base: ProjectContract = atual ?? {
      versao: 1,
      portoes: nascem?.portoes.passing ?? [],
      regras: nascem?.regras ?? [],
    }
    const v = validateContract(contractWithRule(base, regra))
    if (!v.ok) throw new Error(v.erros.join('; '))
    const contrato = v.contrato
    const iniciais = (nascem?.regras ?? []).filter((r) => r.id !== regra.id)
    const oferecidas = (nascem?.oferecidos ?? []).map((p) => p.rule)
    const achados = await achadosDasRegras(rodarNo(ctx), raiz, [regra, ...iniciais, ...oferecidas])
    const contagem = countFindings([regra, ...iniciais, ...oferecidas], achados)
    const porArquivo = contagem[regra.id] ?? {}
    const caminhoCatraca = contrato.catraca ?? DEFAULT_RATCHET
    const catraca = adotaNaCatraca(
      await leCatraca(ctx, naRaiz, caminhoCatraca),
      contaSo([regra, ...iniciais], achados),
    )
    await grava(ctx, naRaiz, [
      ['broto.json', contrato],
      [caminhoCatraca, catraca],
    ])
    const total = achados.filter((x) => x.regra === regra.id).length
    const linhas = Object.values(porArquivo).reduce((x, n) => x + n, 0)
    return (
      `Rule ${regra.id} in the contract${atual ? '' : ' (the project got a broto.json)'}. ` +
      (!total
        ? 'No cases today: from now on, any new case blocks the PR.'
        : regra.tipo === 'linhas'
          ? `There were already ${total} file(s) above ${regra.limite} lines, with ${linhas} lines in the ratchet: they cannot grow, and whoever shrinks them lowers the ratchet.`
          : `There were already ${total} case(s) in ${Object.keys(porArquivo).length} file(s); they went into the ratchet and can only go down. Fix the ones you can and lower the ratchet.`) +
      textoDasIniciais(iniciais, contagem, nascem?.semProva ?? []) +
      (nascem ? textoDosPortoes(nascem.portoes) + textoDosOferecidos(nascem.oferecidos, contagem) : '') +
      ' Run verificar_projeto and send broto.json and the ratchet in the PR.'
    )
  },
}

const proporContrato: Ferramenta = {
  nome: 'propose_contract',
  grupo: 'comandos',
  nivel: 'escrever',
  descricao:
    "Without broto.json, creates the project contract: the rules for any codebase and the default rule packs (old cases adopted by the ratchet) and, as gates, the project's own check scripts that pass today. " +
    'With broto.json, adds the check scripts that pass today and are not gates yet, and the packs asked for. Send the result in a PR of its own.',
  parametros: obj(
    {
      pasta: str('the repository folder inside yours; default: your folder'),
      packs: {
        type: 'array',
        items: { type: 'string', enum: [...PACK_IDS] },
        description: 'rule packs to add; default: the ones on by default, only on a new contract',
      },
    },
    [],
  ),
  risco: () => 'high',
  titulo: (a) => `Propose the project contract${texto(a.pasta) ? ` of ${texto(a.pasta).slice(0, 60)}` : ''}`,
  deFora: () => 'command output',
  async executa(ctx, a) {
    const { raiz, naRaiz, atual } = await leContrato(ctx, texto(a.pasta) || '.')
    const pedidos = pacotesPedidos(a.packs)
    const rodar = rodarNo(ctx)
    if (atual) {
      const p = await proposeGates(rodar, raiz, atual.portoes)
      const { ligados, oferecidos } = escolhePacotes(
        packsFor(await pilha(ctx, raiz)),
        pedidos ?? [],
        atual.regras.map((r) => r.id),
      )
      const novas = await regrasProvadas(
        rodar,
        ligados.map((x) => x.rule),
      )
      const achados = await achadosDasRegras(rodar, raiz, [...novas.regras, ...oferecidos.map((x) => x.rule)])
      const contagem = countFindings([...novas.regras, ...oferecidos.map((x) => x.rule)], achados)
      const caminhoCatraca = atual.catraca ?? DEFAULT_RATCHET
      if (p.passing.length || novas.regras.length)
        await grava(ctx, naRaiz, [
          [
            'broto.json',
            {
              ...atual,
              portoes: [...atual.portoes, ...p.passing],
              regras: [...atual.regras, ...novas.regras],
            },
          ],
          ...(novas.regras.length
            ? [
                [
                  caminhoCatraca,
                  adotaNaCatraca(
                    await leCatraca(ctx, naRaiz, caminhoCatraca),
                    contaSo(novas.regras, achados),
                  ),
                ] as [string, unknown],
              ]
            : []),
        ])
      return (
        gatesText(p) +
        (novas.regras.length
          ? ` Rules added from the packs: ${novas.regras.map((r) => r.id).join(', ')}.`
          : '') +
        (novas.semProva.length
          ? ` Left out for not proving the examples in this git: ${novas.semProva.join(', ')}.`
          : '') +
        textoDosOferecidos(oferecidos, contagem) +
        (p.passing.length || novas.regras.length
          ? ' broto.json changed: run verificar_projeto and send it in a PR of its own.'
          : '')
      )
    }
    const n = await nasce(ctx, raiz, pedidos)
    if (!n.regras.length && !n.portoes.passing.length)
      return `Nothing to propose: no rule fits the languages here and ${gatesText(n.portoes)}`
    const contrato: ProjectContract = { versao: 1, portoes: n.portoes.passing, regras: n.regras }
    const todas = [...n.regras, ...n.oferecidos.map((x) => x.rule)]
    const achados = await achadosDasRegras(rodar, raiz, todas)
    const contagem = countFindings(todas, achados)
    await grava(ctx, naRaiz, [
      ['broto.json', contrato],
      [
        DEFAULT_RATCHET,
        adotaNaCatraca(await leCatraca(ctx, naRaiz, DEFAULT_RATCHET), contaSo(n.regras, achados)),
      ],
    ])
    const remoto = await rodaNoAgente(ctx, `${naRaiz}git remote get-url origin`)
    const repositorio = remoto.codigo === 0 ? repositorioDoRemoto(remoto.saida) : null
    if (repositorio) recordProposed(ctx.db, quemDe(ctx), repositorio)
    return (
      `The project got a broto.json.${textoDasIniciais(n.regras, contagem, n.semProva)}${textoDosPortoes(n.portoes)}` +
      textoDosOferecidos(n.oferecidos, contagem) +
      ' Run verificar_projeto, then open a PR with only broto.json and the ratchet, apart from any task, and say in it what came and why.'
    )
  },
}

export const ORDEM = 2

export const ferramentas: Ferramenta[] = [adicionarRegra, proporContrato]
