import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'
import { parseArgs } from 'node:util'
import { config } from '../packages/config/src/index'
import {
  avalia,
  type CasoDeAvaliacao,
  type ResultadoDaAvaliacao,
} from '../packages/motor/src/avaliacao/cega/avaliacaoCega'
import { abrePonteLocal } from '../packages/motor/src/avaliacao/cega/ponteDoCaso'
import type { Provedor } from '../packages/motor/src/historico'
import { anthropic } from '../packages/motor/src/provedores/anthropic'
import { claudeCode } from '../packages/motor/src/provedores/claudeCode'
import { openai } from '../packages/motor/src/provedores/openai'
import { pastaTemporaria } from '../packages/tipos/src/temporaria'

const AJUDA = `Blind evaluation of two versions of a prompt or skill.

bun scripts/avaliacao.ts --caso <caso.json> --a <versao-a.md> --b <versao-b.md>
  --candidato anthropic:<model> --juiz openai:<model> [--rodadas 2] [--saida prova/avaliacao.json]

Providers: anthropic, openai and claude-code (the Claude plan login, no key).
Keys: ANTHROPIC_API_KEY and OPENAI_API_KEY (OPENAI_BASE_URL for another compatible address).

With the Claude plan only (a judge from the same provider must be another model):
bun scripts/avaliacao.ts --caso <caso.json> --a <versao-a.md> --b <versao-b.md>
  --candidato claude-code:<model> --juiz claude-code:<other-model>
Usage counts against the plan credit. CLAUDE_BIN points to the binary if claude is not on PATH.`

export function provedorDe(
  fornecedor: string,
  c = config(),
  acha: (bin: string) => string | null = (bin) => Bun.which(bin),
): Provedor {
  if (fornecedor === 'claude-code') {
    const bin = acha(c.CLAUDE_BIN)
    if (!bin) throw new Error(`could not find ${c.CLAUDE_BIN}: install Claude Code or set CLAUDE_BIN`)
    return claudeCode(bin)
  }
  if (fornecedor === 'anthropic') {
    if (!c.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is missing')
    return anthropic(c.ANTHROPIC_API_KEY)
  }
  if (fornecedor === 'openai') {
    if (!c.OPENAI_API_KEY && !c.OPENAI_BASE_URL) throw new Error('OPENAI_API_KEY is missing')
    return openai(c.OPENAI_BASE_URL ?? 'https://api.openai.com/v1', c.OPENAI_API_KEY)
  }
  throw new Error(`unknown provider: ${fornecedor} (use anthropic, openai or claude-code)`)
}

export function separaModelo(valor: string): { fornecedor: string; modelo: string } {
  const i = valor.indexOf(':')
  if (i <= 0 || i === valor.length - 1)
    throw new Error(`use provider:model, like anthropic:<model> (got "${valor}")`)
  return { fornecedor: valor.slice(0, i), modelo: valor.slice(i + 1) }
}

export function resumo(r: ResultadoDaAvaliacao): string {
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

async function roda(values: {
  caso: string
  a: string
  b: string
  rodadas: string
  candidato: string
  juiz: string
  saida: string
}) {
  const caso = JSON.parse(readFileSync(values.caso, 'utf8')) as CasoDeAvaliacao
  const versao = (caminho: string) => ({ nome: basename(caminho), sistema: readFileSync(caminho, 'utf8') })
  const candidato = separaModelo(values.candidato)
  const juiz = separaModelo(values.juiz)
  const ponte = (fornecedor: string) => (fornecedor === 'claude-code' ? abrePonteLocal() : undefined)
  const pasta = pastaTemporaria('broto-avaliacao-')
  const r = await avalia({
    caso,
    a: versao(values.a),
    b: versao(values.b),
    candidato: provedorDe(candidato.fornecedor),
    modeloDoCandidato: candidato.modelo,
    fornecedorDoCandidato: candidato.fornecedor,
    juiz: provedorDe(juiz.fornecedor),
    modeloDoJuiz: juiz.modelo,
    fornecedorDoJuiz: juiz.fornecedor,
    rodadas: Number(values.rodadas),
    ponteDoCandidato: ponte(candidato.fornecedor),
    ponteDoJuiz: ponte(juiz.fornecedor),
    pasta,
  }).finally(() => rmSync(pasta, { recursive: true, force: true }))
  mkdirSync(dirname(values.saida), { recursive: true })
  writeFileSync(values.saida, `${JSON.stringify(r, null, 2)}\n`)
  process.stdout.write(`${resumo(r)}\nResult in ${values.saida}\n`)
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
    process.stdout.write(`${AJUDA}\n`)
    process.exit(values.ajuda ? 0 : 2)
  }
  const { caso: arquivoDoCaso, a, b, candidato, juiz } = values
  try {
    await roda({ ...values, caso: arquivoDoCaso, a, b, candidato, juiz })
  } catch (e) {
    process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`)
    process.exit(1)
  }
}
