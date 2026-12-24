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
} from '@broto/types/contract'
import { initialRules } from '@broto/types/initialContract'
import { PACK_IDS, type PackId, packsFor, type RulePack, type Stack, usesReact } from '@broto/types/rulePacks'
import { recordProposed, whoOf } from '../contractNudge'
import { provenRules, remoteRepository, rootLanguages, ruleFindings } from '../projectContract'
import { type GateProposal, proposeGates, readProjectFiles, textGates } from '../projectGates'
import { readIntegerFile } from '../readIntegerFile'
import { type Context, obj, runInAgent, str, type Tool, text } from './common'

const textList = (v: unknown) => (Array.isArray(v) ? v.map(String) : [])

const requestExamples = (v: unknown): RuleExamples => {
  const b = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  return { casa: textList(b.casa), naoCasa: textList(b.naoCasa) }
}

const lineExamples = (v: unknown): LineExamples => {
  const e = requestExamples(v)
  return { casa: e.casa.map(Number), naoCasa: e.naoCasa.map(Number) }
}

function initialText(initial: ContractRule[], count: Ratchet, withoutProof: string[]) {
  if (!initial.length && !withoutProof.length) return ''
  const cases = initial.reduce((s, r) => s + Object.values(count[r.id] ?? {}).reduce((x, n) => x + n, 0), 0)
  return (
    (initial.length
      ? ` The contract was also born with the rules for any codebase: ${initial.map((r) => r.id).join(', ')}` +
        (cases ? `, with ${cases} old case(s) adopted into the ratchet` : '') +
        '. The person decides in the PR whether any of them goes.'
      : '') +
    (withoutProof.length
      ? ` Left out for not proving the examples in this git: ${withoutProof.join(', ')}.`
      : '')
  )
}

const runIn = (ctx: Context) => (c: string, seconds?: number) =>
  runInAgent(ctx, c, seconds ? { segundos: seconds } : {})

async function readContract(ctx: Context, folder: string) {
  const rRoot = await runInAgent(ctx, `cd ${quotes(folder)} && git rev-parse --show-toplevel`)
  if (rRoot.codigo !== 0) throw new Error(`${folder} is not a git repository`)
  const root = rRoot.saida.trim()
  const inRoot = `cd ${quotes(root)} && `
  const read = await readIntegerFile((c) => runInAgent(ctx, c), inRoot, 'broto.json')
  if (read.codigo !== 0 || !read.saida.trim()) return { raiz: root, naRaiz: inRoot, atual: null }
  let raw: unknown
  try {
    raw = JSON.parse(read.saida)
  } catch {
    throw new Error('the repository broto.json is not valid JSON; fix it first')
  }
  const v = validateContract(raw)
  if (!v.ok) throw new Error(`broto.json is already invalid: ${v.erros.join('; ')}`)
  return { raiz: root, naRaiz: inRoot, atual: v.contrato }
}

async function readRatchet(ctx: Context, inRoot: string, path: string): Promise<Ratchet> {
  const read = await readIntegerFile((c) => runInAgent(ctx, c), inRoot, quotes(path))
  try {
    if (read.codigo === 0 && read.saida.trim()) return JSON.parse(read.saida) as Ratchet
  } catch {
    return {}
  }
  return {}
}

async function record(ctx: Context, inRoot: string, files: [string, unknown][]) {
  for (const [path, value] of files) {
    const content = `${JSON.stringify(value, null, 2)}\n`
    const r = await runInAgent(
      ctx,
      `${inRoot}mkdir -p "$(dirname ${quotes(path)})" && printf %s ${quotes(Buffer.from(content).toString('base64'))} | base64 -d > ${quotes(path)}`,
    )
    if (r.codigo !== 0) throw new Error(`could not save the contract: ${r.saida}`)
  }
}

function adoptInRatchet(ratchet: Ratchet, count: Ratchet) {
  for (const [id, n] of Object.entries(count))
    ratchet[id] = Object.fromEntries(Object.entries(n).sort(([x], [y]) => x.localeCompare(y)))
  return ratchet
}

async function stackTrace(ctx: Context, root: string): Promise<Stack> {
  const execute = runIn(ctx)
  const pkg = (await readProjectFiles(execute, root)).get('package.json')
  return { linguagens: await rootLanguages(execute, root), react: pkg !== undefined && usesReact(pkg) }
}

function choosePackages(fit: RulePack[], requests: PackId[] | null, alreadyHas: string[]) {
  const free = fit.filter((p) => !alreadyHas.includes(p.rule.id))
  const enable = (p: RulePack) => (requests ? requests.includes(p.id) : p.byDefault)
  return { ligados: free.filter(enable), oferecidos: free.filter((p) => !enable(p)) }
}

const requestPackages = (v: unknown): PackId[] | null =>
  Array.isArray(v) ? PACK_IDS.filter((id) => v.map(String).includes(id)) : null

async function spawn(ctx: Context, root: string, requests: PackId[] | null = null) {
  const execute = runIn(ctx)
  const stack = await stackTrace(ctx, root)
  const { ligados, oferecidos } = choosePackages(packsFor(stack), requests, [])
  const proven = await provenRules(execute, [
    ...initialRules(stack.linguagens),
    ...ligados.map((p) => p.rule),
  ])
  return { ...proven, oferecidos, portoes: await proposeGates(execute, root) }
}

const onlyAccount = (rules: ContractRule[], findings: ContractFinding[]) =>
  countFindings(
    rules,
    findings.filter((x) => rules.some((r) => r.id === x.regra)),
  )

function offeredText(offered: RulePack[], count: Ratchet) {
  if (!offered.length) return ''
  const cases = (p: RulePack) => Object.values(count[p.rule.id] ?? {}).reduce((x, n) => x + n, 0)
  return (
    ` Optional rule pack(s) that fit this stack, not added: ${offered.map((p) => `${p.id} (rule ${p.rule.id}, ${cases(p)} case(s) today that the ratchet would adopt)`).join('; ')}. ` +
    `List them in the PR description so the person can choose; to add one, run propose_contract with packs ${JSON.stringify(offered.map((p) => p.id))} on the same branch.`
  )
}

const gateText = (p: GateProposal) => ` ${textGates(p)}`

const addRule: Tool = {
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
  titulo: (a) =>
    `Add the rule ${text(a.id).slice(0, 40)} to the contract (without a broto.json, runs the project's own check scripts)`,
  deFora: () => 'command output',
  async executa(ctx, a) {
    const folder = text(a.pasta) || '.'
    const common = {
      id: text(a.id).trim(),
      arquivos: Array.isArray(a.arquivos) ? a.arquivos.map(String) : [],
      mensagem: text(a.mensagem).trim(),
    }
    const rule: ContractRule =
      a.tipo === 'linhas'
        ? { ...common, tipo: 'linhas', limite: Number(a.limite), exemplos: lineExamples(a.exemplos) }
        : {
            ...common,
            padrao: text(a.padrao),
            ...(a.tipo === 'arquivo' ? { tipo: 'arquivo' as const } : {}),
            exemplos: requestExamples(a.exemplos),
          }
    const { raiz, naRaiz, atual } = await readContract(ctx, folder)
    const preview = validateContract(contractWithRule(atual, rule))
    if (!preview.ok) throw new Error(preview.erros.join('; '))
    const proof = await runInAgent(ctx, proofCommand(rule), { segundos: 60 })
    const failures = proofFailures(rule, proof.saida)
    if (failures.length) throw new Error(`the rule does not prove what it says: ${failures.join('; ')}`)
    const spawns = atual ? null : await spawn(ctx, raiz)
    const base: ProjectContract = atual ?? {
      versao: 1,
      portoes: spawns?.portoes.passing ?? [],
      regras: spawns?.regras ?? [],
    }
    const v = validateContract(contractWithRule(base, rule))
    if (!v.ok) throw new Error(v.erros.join('; '))
    const contract = v.contrato
    const initial = (spawns?.regras ?? []).filter((r) => r.id !== rule.id)
    const offered = (spawns?.oferecidos ?? []).map((p) => p.rule)
    const findings = await ruleFindings(runIn(ctx), raiz, [rule, ...initial, ...offered])
    const count = countFindings([rule, ...initial, ...offered], findings)
    const byFile = count[rule.id] ?? {}
    const ratchetPath = contract.catraca ?? DEFAULT_RATCHET
    const ratchet = adoptInRatchet(
      await readRatchet(ctx, naRaiz, ratchetPath),
      onlyAccount([rule, ...initial], findings),
    )
    await record(ctx, naRaiz, [
      ['broto.json', contract],
      [ratchetPath, ratchet],
    ])
    const total = findings.filter((x) => x.regra === rule.id).length
    const lines = Object.values(byFile).reduce((x, n) => x + n, 0)
    return (
      `Rule ${rule.id} in the contract${atual ? '' : ' (the project got a broto.json)'}. ` +
      (!total
        ? 'No cases today: from now on, any new case blocks the PR.'
        : rule.tipo === 'linhas'
          ? `There were already ${total} file(s) above ${rule.limite} lines, with ${lines} lines in the ratchet: they cannot grow, and whoever shrinks them lowers the ratchet.`
          : `There were already ${total} case(s) in ${Object.keys(byFile).length} file(s); they went into the ratchet and can only go down. Fix the ones you can and lower the ratchet.`) +
      initialText(initial, count, spawns?.semProva ?? []) +
      (spawns ? gateText(spawns.portoes) + offeredText(spawns.oferecidos, count) : '') +
      ' Run verificar_projeto and send broto.json and the ratchet in the PR.'
    )
  },
}

const proposeContract: Tool = {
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
  titulo: (a) =>
    `Propose the project contract${text(a.pasta) ? ` of ${text(a.pasta).slice(0, 60)}` : ''} (runs the project's own check scripts)`,
  deFora: () => 'command output',
  async executa(ctx, a) {
    const { raiz, naRaiz, atual } = await readContract(ctx, text(a.pasta) || '.')
    const requests = requestPackages(a.packs)
    const execute = runIn(ctx)
    if (atual) {
      const p = await proposeGates(execute, raiz, atual.portoes)
      const { ligados, oferecidos } = choosePackages(
        packsFor(await stackTrace(ctx, raiz)),
        requests ?? [],
        atual.regras.map((r) => r.id),
      )
      const fresh = await provenRules(
        execute,
        ligados.map((x) => x.rule),
      )
      const findings = await ruleFindings(execute, raiz, [...fresh.regras, ...oferecidos.map((x) => x.rule)])
      const count = countFindings([...fresh.regras, ...oferecidos.map((x) => x.rule)], findings)
      const ratchetPath = atual.catraca ?? DEFAULT_RATCHET
      if (p.passing.length || fresh.regras.length)
        await record(ctx, naRaiz, [
          [
            'broto.json',
            {
              ...atual,
              portoes: [...atual.portoes, ...p.passing],
              regras: [...atual.regras, ...fresh.regras],
            },
          ],
          ...(fresh.regras.length
            ? [
                [
                  ratchetPath,
                  adoptInRatchet(
                    await readRatchet(ctx, naRaiz, ratchetPath),
                    onlyAccount(fresh.regras, findings),
                  ),
                ] as [string, unknown],
              ]
            : []),
        ])
      return (
        textGates(p) +
        (fresh.regras.length
          ? ` Rules added from the packs: ${fresh.regras.map((r) => r.id).join(', ')}.`
          : '') +
        (fresh.semProva.length
          ? ` Left out for not proving the examples in this git: ${fresh.semProva.join(', ')}.`
          : '') +
        offeredText(oferecidos, count) +
        (p.passing.length || fresh.regras.length
          ? ' broto.json changed: run verificar_projeto and send it in a PR of its own.'
          : '')
      )
    }
    const n = await spawn(ctx, raiz, requests)
    if (!n.regras.length && !n.portoes.passing.length)
      return `Nothing to propose: no rule fits the languages here and ${textGates(n.portoes)}`
    const contract: ProjectContract = { versao: 1, portoes: n.portoes.passing, regras: n.regras }
    const all = [...n.regras, ...n.oferecidos.map((x) => x.rule)]
    const findings = await ruleFindings(execute, raiz, all)
    const count = countFindings(all, findings)
    await record(ctx, naRaiz, [
      ['broto.json', contract],
      [
        DEFAULT_RATCHET,
        adoptInRatchet(await readRatchet(ctx, naRaiz, DEFAULT_RATCHET), onlyAccount(n.regras, findings)),
      ],
    ])
    const remote = await runInAgent(ctx, `${naRaiz}git remote get-url origin`)
    const repository = remote.codigo === 0 ? remoteRepository(remote.saida) : null
    if (repository) recordProposed(ctx.db, whoOf(ctx), repository)
    return (
      `The project got a broto.json.${initialText(n.regras, count, n.semProva)}${gateText(n.portoes)}` +
      offeredText(n.oferecidos, count) +
      ' Run verificar_projeto, then open a PR with only broto.json and the ratchet, apart from any task, and say in it what came and why.'
    )
  },
}

export const CONTRACT_TOOLS_ORDER = 2

export const contractToolsTools: Tool[] = [addRule, proposeContract]
