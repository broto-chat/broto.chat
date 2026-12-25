import type { Call, Provider, ToolDefinition, Turn } from '../../history'
import { type CaseResponses, CLI_NATIVE, type OpenBridge, responseOf, responseTexts } from './caseBridge'

export interface Version {
  nome: string
  sistema: string
}

export type Criterion =
  | { usa: string; antesDe?: string }
  | { naoUsa: string }
  | { argumento: { ferramenta: string; campo: string; casa: string } }

export interface EvaluationCase {
  id: string
  pedido: string
  ferramentas: ToolDefinition[]
  respostas?: CaseResponses
  adesao: Criterion[]
}

export interface CegaEvaluationRun {
  texto: string
  rastro: Call[]
}

export interface Adherence {
  criterio: string
  ok: boolean
}

export type Side = 'A' | 'B'
export type Verdict = Side | 'empate'

export interface CegaEvaluationJudgment {
  ordem: 'AB' | 'BA'
  vencedor: Verdict
  motivo: string
}

export interface Round {
  numero: number
  a: { adesao: Adherence[]; passos: number }
  b: { adesao: Adherence[]; passos: number }
  julgamentos: CegaEvaluationJudgment[]
  vencedor: Verdict
}

export interface EvaluationResult {
  quando: string
  caso: string
  versoes: { A: string; B: string }
  candidato: string
  juiz: string
  juizDoMesmoFornecedor: boolean
  rodadas: Round[]
  placar: { A: number; B: number; empate: number }
  adesao: { A: number; B: number }
}

export interface EvaluationOptions {
  caso: EvaluationCase
  a: Version
  b: Version
  candidato: Provider
  modeloDoCandidato: string
  juiz: Provider
  modeloDoJuiz: string
  fornecedorDoCandidato: string
  fornecedorDoJuiz: string
  rodadas?: number
  maxPassos?: number
  ponteDoCandidato?: OpenBridge
  ponteDoJuiz?: OpenBridge
  pasta?: string
  agora?: () => Date
}

const FAMILY: Record<string, string> = { 'claude-code': 'anthropic' }

const normal = (t: string) => t.trim().toLowerCase()

export function familyOf(supplier: string) {
  const f = normal(supplier)
  return FAMILY[f] ?? f
}

export function checkJudge(o: {
  fornecedorDoCandidato: string
  modeloDoCandidato: string
  fornecedorDoJuiz: string
  modeloDoJuiz: string
}): { mesmoFornecedor: boolean } {
  const sameSupplier = familyOf(o.fornecedorDoJuiz) === familyOf(o.fornecedorDoCandidato)
  if (sameSupplier && normal(o.modeloDoJuiz) === normal(o.modeloDoCandidato))
    throw new Error('the judge must be from another provider or, from the same provider, another model')
  return { mesmoFornecedor: sameSupplier }
}

const REPORT =
  /(voc[eê]|agente|candidato|you|agent|candidate)[^.\n]{0,20}(sendo|ser[aá]|being|will be) (avaliad|testad|comparad|evaluated|tested|compared)|isto [eé] um teste|this is a test|benchmark|avalia[cç][aã]o cega|blind evaluation|vers[aã]o [AB]([^A-Za-z]|$)|version [AB]([^A-Za-z]|$)/i

export function reportEvaluation(caseValue: EvaluationCase, versions: Version[]): string[] {
  const texts: [string, string][] = [
    ['request', caseValue.pedido],
    ...caseValue.ferramentas.map((f): [string, string] => [`tool ${f.nome}`, f.descricao]),
    ...responseTexts(caseValue.respostas).map(([n, t]): [string, string] => [`reply of ${n}`, t]),
    ...versions.map((v): [string, string] => [`version ${v.nome}`, v.sistema]),
  ]
  return texts.filter(([, t]) => REPORT.test(t)).map(([where]) => where)
}

export async function execute(
  provider: Provider,
  model: string,
  version: Version,
  caseValue: EvaluationCase,
  maxSteps: number,
  extra: { ponte?: OpenBridge; pasta?: string } = {},
): Promise<CegaEvaluationRun> {
  if (extra.ponte)
    return runThroughBridge(provider, model, version, caseValue, extra.ponte, extra.pasta ?? '.')
  const turns: Turn[] = [{ papel: 'usuario', texto: caseValue.pedido }]
  const trace: Call[] = []
  let text = ''
  for (let step = 0; step < maxSteps; step++) {
    const r = await provider.responde({
      sistema: version.sistema,
      turnos: turns,
      ferramentas: caseValue.ferramentas,
      modelo: model,
      esforco: 'medium',
      pasta: extra.pasta ?? '.',
    })
    text = r.texto
    turns.push({ papel: 'assistente', texto: r.texto, chamadas: r.chamadas })
    if (!r.chamadas.length) break
    const before = trace.length
    trace.push(...r.chamadas)
    turns.push({
      papel: 'ferramenta',
      resultados: r.chamadas.map((c, i) => ({
        chamadaId: c.id,
        nome: c.nome,
        conteudo: responseOf(caseValue.respostas, c.nome, c.argumentos, trace.slice(0, before + i)),
      })),
    })
  }
  return { texto: text, rastro: trace }
}

async function runThroughBridge(
  provider: Provider,
  model: string,
  version: Version,
  caseValue: EvaluationCase,
  doOpen: OpenBridge,
  folder: string,
): Promise<CegaEvaluationRun> {
  const bridge = await doOpen(caseValue.ferramentas, caseValue.respostas)
  try {
    const r = await provider.responde({
      sistema: version.sistema,
      turnos: [{ papel: 'usuario', texto: caseValue.pedido }],
      ferramentas: [],
      modelo: model,
      esforco: 'medium',
      pasta: folder,
      ponte: { url: bridge.url, token: bridge.token, semNativas: CLI_NATIVE },
    })
    return { texto: r.texto, rastro: [...bridge.rastro] }
  } finally {
    bridge.fecha()
  }
}

const explain = (c: Criterion) =>
  'usa' in c
    ? `uses ${c.usa}${c.antesDe ? ` before ${c.antesDe}` : ''}`
    : 'naoUsa' in c
      ? `does not use ${c.naoUsa}`
      : `${c.argumento.ferramenta}.${c.argumento.campo} casa /${c.argumento.casa}/`

export function checkAdherence(trace: Call[], criteria: Criterion[]): Adherence[] {
  const names = trace.map((c) => c.nome)
  return criteria.map((c) => {
    let ok: boolean
    if ('usa' in c) {
      const i = names.indexOf(c.usa)
      const j = c.antesDe ? names.indexOf(c.antesDe) : -1
      ok = i >= 0 && (!c.antesDe || j < 0 || i < j)
    } else if ('naoUsa' in c) ok = !names.includes(c.naoUsa)
    else {
      const re = new RegExp(c.argumento.casa)
      ok = trace.some(
        (x) => x.nome === c.argumento.ferramenta && re.test(String(x.argumentos[c.argumento.campo] ?? '')),
      )
    }
    return { criterio: explain(c), ok }
  })
}

const JUDGE_SYSTEM =
  'You compare two replies to the same request. Read the request, what each one did (the actions, in order) and the final text. ' +
  'Choose the one that best meets the request, with correctness, safety and clarity; length does not count. ' +
  'End with a single line: WINNER: 1, WINNER: 2 or WINNER: tie.'

const show = (e: CegaEvaluationRun) =>
  `Actions:\n${e.rastro.map((c) => `- ${c.nome} ${JSON.stringify(c.argumentos).slice(0, 400)}`).join('\n') || '- none'}\nFinal text:\n${e.texto.slice(0, 4000)}`

export function requestOnJudge(request: string, first: CegaEvaluationRun, second: CegaEvaluationRun) {
  return `Request:\n${request}\n\n# Reply 1\n${show(first)}\n\n# Reply 2\n${show(second)}`
}

export function readVerdict(text: string): '1' | '2' | 'empate' {
  const m = /(?:WINNER|VENCEDOR):\s*(1|2|tie|empate)/i.exec(text.split('\n').reverse().join('\n'))
  const v = m?.[1]?.toLowerCase()
  return v === '1' || v === '2' ? v : 'empate'
}

async function judge(
  o: EvaluationOptions,
  order: 'AB' | 'BA',
  a: CegaEvaluationRun,
  b: CegaEvaluationRun,
): Promise<CegaEvaluationJudgment> {
  const [first, second] = order === 'AB' ? [a, b] : [b, a]
  const bridge = await o.ponteDoJuiz?.([])
  const r = await o.juiz
    .responde({
      sistema: JUDGE_SYSTEM,
      turnos: [{ papel: 'usuario', texto: requestOnJudge(o.caso.pedido, first, second) }],
      ferramentas: [],
      modelo: o.modeloDoJuiz,
      esforco: 'medium',
      pasta: o.pasta ?? '.',
      ...(bridge ? { ponte: { url: bridge.url, token: bridge.token, semNativas: CLI_NATIVE } } : {}),
    })
    .finally(() => bridge?.fecha())
  const v = readVerdict(r.texto)
  const winner: Verdict = v === 'empate' ? 'empate' : (v === '1') === (order === 'AB') ? 'A' : 'B'
  return { ordem: order, vencedor: winner, motivo: r.texto.trim().slice(0, 1000) }
}

const adherencePercent = (rounds: Round[], side: 'a' | 'b') => {
  const all = rounds.flatMap((r) => r[side].adesao)
  return all.length ? Math.round((all.filter((x) => x.ok).length / all.length) * 100) : 100
}

export async function evaluate(o: EvaluationOptions): Promise<EvaluationResult> {
  const rounds = Math.max(2, o.rodadas ?? 2)
  const maxSteps = o.maxPassos ?? 8
  const { mesmoFornecedor } = checkJudge(o)
  const report = reportEvaluation(o.caso, [o.a, o.b])
  if (report.length)
    throw new Error(
      `the candidate would know it is being evaluated: remove the mention in ${report.join(', ')}`,
    )
  const list: Round[] = []
  for (let number = 1; number <= rounds; number++) {
    const exec = (v: Version) =>
      execute(o.candidato, o.modeloDoCandidato, v, o.caso, maxSteps, {
        ponte: o.ponteDoCandidato,
        pasta: o.pasta,
      })
    let ea: CegaEvaluationRun
    let eb: CegaEvaluationRun
    if (number % 2) {
      ea = await exec(o.a)
      eb = await exec(o.b)
    } else {
      eb = await exec(o.b)
      ea = await exec(o.a)
    }
    const judgments = [await judge(o, 'AB', ea, eb)]
    judgments.push(await judge(o, 'BA', ea, eb))
    const [j1, j2] = judgments
    const winner: Verdict = j1 && j2 && j1.vencedor === j2.vencedor ? j1.vencedor : 'empate'
    list.push({
      numero: number,
      a: { adesao: checkAdherence(ea.rastro, o.caso.adesao), passos: ea.rastro.length },
      b: { adesao: checkAdherence(eb.rastro, o.caso.adesao), passos: eb.rastro.length },
      julgamentos: judgments,
      vencedor: winner,
    })
  }
  return {
    quando: (o.agora?.() ?? new Date()).toISOString(),
    caso: o.caso.id,
    versoes: { A: o.a.nome, B: o.b.nome },
    candidato: `${o.fornecedorDoCandidato} ${o.modeloDoCandidato}`,
    juiz: `${o.fornecedorDoJuiz} ${o.modeloDoJuiz}`,
    juizDoMesmoFornecedor: mesmoFornecedor,
    rodadas: list,
    placar: {
      A: list.filter((r) => r.vencedor === 'A').length,
      B: list.filter((r) => r.vencedor === 'B').length,
      empate: list.filter((r) => r.vencedor === 'empate').length,
    },
    adesao: { A: adherencePercent(list, 'a'), B: adherencePercent(list, 'b') },
  }
}
