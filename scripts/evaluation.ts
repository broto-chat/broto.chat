import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'
import { parseArgs } from 'node:util'
import { config } from '../packages/config/src/index'
import { openLocalBridge } from '../packages/engine/src/evaluation/cega/caseBridge'
import {
  type EvaluationCase,
  type EvaluationResult,
  evaluate,
} from '../packages/engine/src/evaluation/cega/cegaEvaluation'
import type { Provider } from '../packages/engine/src/history'
import { anthropic } from '../packages/engine/src/providers/anthropic'
import { claudeCode } from '../packages/engine/src/providers/claudeCode'
import { openai } from '../packages/engine/src/providers/openai'
import { temporaryFolder } from '../packages/types/src/temporary'

const HELP = `Blind evaluation of two versions of a prompt or skill.

bun scripts/evaluation.ts --caso <caso.json> --a <versao-a.md> --b <versao-b.md>
  --candidato anthropic:<model> --juiz openai:<model> [--rodadas 2] [--saida prova/avaliacao.json]

Providers: anthropic, openai and claude-code (the Claude plan login, no key).
Keys: ANTHROPIC_API_KEY and OPENAI_API_KEY (OPENAI_BASE_URL for another compatible address).

With the Claude plan only (a judge from the same provider must be another model):
bun scripts/evaluation.ts --caso <caso.json> --a <versao-a.md> --b <versao-b.md>
  --candidato claude-code:<model> --juiz claude-code:<other-model>
Usage counts against the plan credit. CLAUDE_BIN points to the binary if claude is not on PATH.`

export function providerOf(
  supplier: string,
  c = config(),
  find: (bin: string) => string | null = (bin) => Bun.which(bin),
): Provider {
  if (supplier === 'claude-code') {
    const bin = find(c.CLAUDE_BIN)
    if (!bin) throw new Error(`could not find ${c.CLAUDE_BIN}: install Claude Code or set CLAUDE_BIN`)
    return claudeCode(bin)
  }
  if (supplier === 'anthropic') {
    if (!c.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is missing')
    return anthropic(c.ANTHROPIC_API_KEY)
  }
  if (supplier === 'openai') {
    if (!c.OPENAI_API_KEY && !c.OPENAI_BASE_URL) throw new Error('OPENAI_API_KEY is missing')
    return openai(c.OPENAI_BASE_URL ?? 'https://api.openai.com/v1', c.OPENAI_API_KEY)
  }
  throw new Error(`unknown provider: ${supplier} (use anthropic, openai or claude-code)`)
}

export function splitModel(value: string): { fornecedor: string; modelo: string } {
  const i = value.indexOf(':')
  if (i <= 0 || i === value.length - 1)
    throw new Error(`use provider:model, like anthropic:<model> (got "${value}")`)
  return { fornecedor: value.slice(0, i), modelo: value.slice(i + 1) }
}

export function summary(r: EvaluationResult): string {
  return [
    `Case ${r.caso}: ${r.rodadas.length} rounds, candidate ${r.candidato}, judge ${r.juiz}.`,
    `${r.versoes.A} (A) won ${r.placar.A}, ${r.versoes.B} (B) won ${r.placar.B}, ${r.placar.empate} tie(s).`,
    `Trace adherence: A ${r.adesao.A}%, B ${r.adesao.B}%.`,
    ...(r.juizDoMesmoFornecedor
      ? [
          'Warning: judge from the same provider as the candidate (another model). It may favor the house style: adherence weighs more than the score.',
        ]
      : []),
  ].join('\n')
}

async function exec(values: {
  caso: string
  a: string
  b: string
  rodadas: string
  candidato: string
  juiz: string
  saida: string
}) {
  const caseValue = JSON.parse(readFileSync(values.caso, 'utf8')) as EvaluationCase
  const version = (path: string) => ({ nome: basename(path), sistema: readFileSync(path, 'utf8') })
  const candidate = splitModel(values.candidato)
  const judge = splitModel(values.juiz)
  const bridge = (supplier: string) => (supplier === 'claude-code' ? openLocalBridge() : undefined)
  const folder = temporaryFolder('broto-avaliacao-')
  const r = await evaluate({
    caso: caseValue,
    a: version(values.a),
    b: version(values.b),
    candidato: providerOf(candidate.fornecedor),
    modeloDoCandidato: candidate.modelo,
    fornecedorDoCandidato: candidate.fornecedor,
    juiz: providerOf(judge.fornecedor),
    modeloDoJuiz: judge.modelo,
    fornecedorDoJuiz: judge.fornecedor,
    rodadas: Number(values.rodadas),
    ponteDoCandidato: bridge(candidate.fornecedor),
    ponteDoJuiz: bridge(judge.fornecedor),
    pasta: folder,
  }).finally(() => rmSync(folder, { recursive: true, force: true }))
  mkdirSync(dirname(values.saida), { recursive: true })
  writeFileSync(values.saida, `${JSON.stringify(r, null, 2)}\n`)
  process.stdout.write(`${summary(r)}\nResult in ${values.saida}\n`)
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      caso: { type: 'string' },
      a: { type: 'string' },
      b: { type: 'string' },
      rodadas: { type: 'string', default: '2' },
      candidato: { type: 'string' },
      juiz: { type: 'string' },
      saida: { type: 'string', default: 'prova/avaliacao.json' },
      ajuda: { type: 'boolean' },
    },
  })
  if (values.ajuda || !values.caso || !values.a || !values.b || !values.candidato || !values.juiz) {
    process.stdout.write(`${HELP}\n`)
    process.exit(values.ajuda ? 0 : 2)
  }
  const { caso: caseFile, a, b, candidato, juiz } = values
  try {
    await exec({ ...values, caso: caseFile, a, b, candidato, juiz })
  } catch (e) {
    process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`)
    process.exit(1)
  }
}
