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

const AJUDA = `Avaliação cega de duas versões de um prompt ou habilidade.

bun scripts/avaliacao.ts --caso <caso.json> --a <versao-a.md> --b <versao-b.md>
  --candidato anthropic:<modelo> --juiz openai:<modelo> [--rodadas 2] [--saida prova/avaliacao.json]

Fornecedores: anthropic, openai e claude-code (o login do plano Claude, sem chave).
Chaves: ANTHROPIC_API_KEY e OPENAI_API_KEY (OPENAI_BASE_URL para outro endereço compatível).

Só com o plano Claude (juiz do mesmo fornecedor precisa ser de outro modelo):
bun scripts/avaliacao.ts --caso <caso.json> --a <versao-a.md> --b <versao-b.md>
  --candidato claude-code:<modelo> --juiz claude-code:<outro-modelo>
O uso conta no crédito do plano. CLAUDE_BIN aponta o binário se o claude não estiver no PATH.`

export function provedorDe(
  fornecedor: string,
  c = config(),
  acha: (bin: string) => string | null = (bin) => Bun.which(bin),
): Provedor {
  if (fornecedor === 'claude-code') {
    const bin = acha(c.CLAUDE_BIN)
    if (!bin) throw new Error(`não achei o ${c.CLAUDE_BIN}: instale o Claude Code ou aponte CLAUDE_BIN`)
    return claudeCode(bin)
  }
  if (fornecedor === 'anthropic') {
    if (!c.ANTHROPIC_API_KEY) throw new Error('falta ANTHROPIC_API_KEY')
    return anthropic(c.ANTHROPIC_API_KEY)
  }
  if (fornecedor === 'openai') {
    if (!c.OPENAI_API_KEY && !c.OPENAI_BASE_URL) throw new Error('falta OPENAI_API_KEY')
    return openai(c.OPENAI_BASE_URL ?? 'https://api.openai.com/v1', c.OPENAI_API_KEY)
  }
  throw new Error(`fornecedor desconhecido: ${fornecedor} (use anthropic, openai ou claude-code)`)
}

export function separaModelo(valor: string): { fornecedor: string; modelo: string } {
  const i = valor.indexOf(':')
  if (i <= 0 || i === valor.length - 1)
    throw new Error(`use fornecedor:modelo, como anthropic:<modelo> (veio "${valor}")`)
  return { fornecedor: valor.slice(0, i), modelo: valor.slice(i + 1) }
}

export function resumo(r: ResultadoDaAvaliacao): string {
  return [
    `Caso ${r.caso}: ${r.rodadas.length} rodadas, candidato ${r.candidato}, juiz ${r.juiz}.`,
    `${r.versoes.A} (A) venceu ${r.placar.A}, ${r.versoes.B} (B) venceu ${r.placar.B}, ${r.placar.empate} empate(s).`,
    `Adesão no rastro: A ${r.adesao.A}%, B ${r.adesao.B}%.`,
    ...(r.juizDoMesmoFornecedor
      ? [
          'Aviso: juiz do mesmo fornecedor do candidato (outro modelo). Ele pode gostar mais do estilo da casa: a adesão pesa mais que o placar.',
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
  process.stdout.write(`${resumo(r)}\nResultado em ${values.saida}\n`)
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
