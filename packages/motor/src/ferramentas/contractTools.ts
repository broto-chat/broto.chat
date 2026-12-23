import {
  aspas,
  CATRACA_PADRAO,
  type Catraca,
  type ContratoProjeto,
  comandoDaProva,
  comRegra,
  contaAchados,
  type ExemplosDaRegra,
  type ExemplosDeLinhas,
  falhasDaProva,
  type RegraContrato,
  validaContrato,
} from '@broto/tipos/contrato'
import { quemDe, recordProposed } from '../contractNudge'
import { achadosDasRegras, regrasQueNascem, repositorioDoRemoto } from '../contratoProjeto'
import { leArquivoInteiro } from '../leArquivoInteiro'
import { type GateProposal, gatesText, proposeGates } from '../projectGates'
import { type Contexto, type Ferramenta, obj, rodaNoAgente, str, texto } from './comum'

const listaDeTextos = (v: unknown) => (Array.isArray(v) ? v.map(String) : [])

const exemplosDoPedido = (v: unknown): ExemplosDaRegra => {
  const b = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  return { casa: listaDeTextos(b.casa), naoCasa: listaDeTextos(b.naoCasa) }
}

const exemplosDeLinhas = (v: unknown): ExemplosDeLinhas => {
  const e = exemplosDoPedido(v)
  return { casa: e.casa.map(Number), naoCasa: e.naoCasa.map(Number) }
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

const rodarNo = (ctx: Contexto) => (c: string, segundos?: number) =>
  rodaNoAgente(ctx, c, segundos ? { segundos } : {})

async function leContrato(ctx: Contexto, pasta: string) {
  const raizR = await rodaNoAgente(ctx, `cd ${aspas(pasta)} && git rev-parse --show-toplevel`)
  if (raizR.codigo !== 0) throw new Error(`${pasta} is not a git repository`)
  const raiz = raizR.saida.trim()
  const naRaiz = `cd ${aspas(raiz)} && `
  const lido = await leArquivoInteiro((c) => rodaNoAgente(ctx, c), naRaiz, 'broto.json')
  if (lido.codigo !== 0 || !lido.saida.trim()) return { raiz, naRaiz, atual: null }
  let bruto: unknown
  try {
    bruto = JSON.parse(lido.saida)
  } catch {
    throw new Error('the repository broto.json is not valid JSON; fix it first')
  }
  const v = validaContrato(bruto)
  if (!v.ok) throw new Error(`broto.json is already invalid: ${v.erros.join('; ')}`)
  return { raiz, naRaiz, atual: v.contrato }
}

async function leCatraca(ctx: Contexto, naRaiz: string, caminho: string): Promise<Catraca> {
  const lida = await leArquivoInteiro((c) => rodaNoAgente(ctx, c), naRaiz, aspas(caminho))
  try {
    if (lida.codigo === 0 && lida.saida.trim()) return JSON.parse(lida.saida) as Catraca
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
      `${naRaiz}mkdir -p "$(dirname ${aspas(caminho)})" && printf %s ${aspas(Buffer.from(conteudo).toString('base64'))} | base64 -d > ${aspas(caminho)}`,
    )
    if (r.codigo !== 0) throw new Error(`could not save the contract: ${r.saida}`)
  }
}

function adotaNaCatraca(catraca: Catraca, contagem: Catraca) {
  for (const [id, n] of Object.entries(contagem))
    catraca[id] = Object.fromEntries(Object.entries(n).sort(([x], [y]) => x.localeCompare(y)))
  return catraca
}

async function nasce(ctx: Contexto, raiz: string) {
  const rodar = rodarNo(ctx)
  const regras = await regrasQueNascem(rodar, raiz)
  const portoes = await proposeGates(rodar, raiz)
  return { ...regras, portoes }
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
    const { raiz, naRaiz, atual } = await leContrato(ctx, pasta)
    const previa = validaContrato(comRegra(atual, regra))
    if (!previa.ok) throw new Error(previa.erros.join('; '))
    const prova = await rodaNoAgente(ctx, comandoDaProva(regra), { segundos: 60 })
    const falhas = falhasDaProva(regra, prova.saida)
    if (falhas.length) throw new Error(`the rule does not prove what it says: ${falhas.join('; ')}`)
    const nascem = atual ? null : await nasce(ctx, raiz)
    const base: ContratoProjeto = atual ?? {
      versao: 1,
      portoes: nascem?.portoes.passing ?? [],
      regras: nascem?.regras ?? [],
    }
    const v = validaContrato(comRegra(base, regra))
    if (!v.ok) throw new Error(v.erros.join('; '))
    const contrato = v.contrato
    const iniciais = (nascem?.regras ?? []).filter((r) => r.id !== regra.id)
    const achados = await achadosDasRegras(rodarNo(ctx), raiz, [regra, ...iniciais])
    const contagem = contaAchados([regra, ...iniciais], achados)
    const porArquivo = contagem[regra.id] ?? {}
    const caminhoCatraca = contrato.catraca ?? CATRACA_PADRAO
    const catraca = adotaNaCatraca(await leCatraca(ctx, naRaiz, caminhoCatraca), contagem)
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
      (nascem ? textoDosPortoes(nascem.portoes) : '') +
      ' Run verificar_projeto and send broto.json and the ratchet in the PR.'
    )
  },
}

const proporContrato: Ferramenta = {
  nome: 'propose_contract',
  grupo: 'comandos',
  nivel: 'escrever',
  descricao:
    "Without broto.json, creates the project contract: the rules for any codebase (old cases adopted by the ratchet) and, as gates, the project's own check scripts that pass today. " +
    'With broto.json, adds the check scripts that pass today and are not gates yet. Send the result in a PR of its own.',
  parametros: obj({ pasta: str('the repository folder inside yours; default: your folder') }, []),
  risco: () => 'alto',
  titulo: (a) => `Propose the project contract${texto(a.pasta) ? ` of ${texto(a.pasta).slice(0, 60)}` : ''}`,
  deFora: () => 'command output',
  async executa(ctx, a) {
    const { raiz, naRaiz, atual } = await leContrato(ctx, texto(a.pasta) || '.')
    if (atual) {
      const p = await proposeGates(rodarNo(ctx), raiz, atual.portoes)
      if (p.passing.length)
        await grava(ctx, naRaiz, [['broto.json', { ...atual, portoes: [...atual.portoes, ...p.passing] }]])
      return `${gatesText(p)}${p.passing.length ? ' broto.json got the new gates: run verificar_projeto and send it in a PR of its own.' : ''}`
    }
    const n = await nasce(ctx, raiz)
    if (!n.regras.length && !n.portoes.passing.length)
      return `Nothing to propose: no rule fits the languages here and ${gatesText(n.portoes)}`
    const contrato: ContratoProjeto = { versao: 1, portoes: n.portoes.passing, regras: n.regras }
    const contagem = contaAchados(n.regras, await achadosDasRegras(rodarNo(ctx), raiz, n.regras))
    await grava(ctx, naRaiz, [
      ['broto.json', contrato],
      [CATRACA_PADRAO, adotaNaCatraca(await leCatraca(ctx, naRaiz, CATRACA_PADRAO), contagem)],
    ])
    const remoto = await rodaNoAgente(ctx, `${naRaiz}git remote get-url origin`)
    const repositorio = remoto.codigo === 0 ? repositorioDoRemoto(remoto.saida) : null
    if (repositorio) recordProposed(ctx.db, quemDe(ctx), repositorio)
    return (
      `The project got a broto.json.${textoDasIniciais(n.regras, contagem, n.semProva)}${textoDosPortoes(n.portoes)}` +
      ' Run verificar_projeto, then open a PR with only broto.json and the ratchet, apart from any task, and say in it what came and why.'
    )
  },
}

export const ORDEM = 2

export const ferramentas: Ferramenta[] = [adicionarRegra, proporContrato]
