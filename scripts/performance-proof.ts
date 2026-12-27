import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { cpus, platform, totalmem } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { measurePerformance, type PerformanceRound } from '../packages/engine/src/pilot'
import { firstExisting, type ProjectContract, performanceCandidates } from '../packages/types/src/contract'
import {
  comparePerformance,
  environmentRatchet,
  lowerInEnvironment,
  type Measures,
  median,
  type PerformanceComparison,
  type PerformanceMetric,
  type PerformanceRatchet,
  round,
  validatePerformanceRatchet,
  variation,
} from '../packages/types/src/performance'

export function readPerformanceRatchet(root: string, contract: ProjectContract) {
  const path = join(
    root,
    firstExisting(performanceCandidates(contract), (c) => existsSync(join(root, c))),
  )
  const v = validatePerformanceRatchet(JSON.parse(readFileSync(path, 'utf8')))
  if (!v.ok) throw new Error(`${path} invalid:\n${v.erros.map((e) => `- ${e}`).join('\n')}`)
  return { caminho: path, catraca: v.catraca }
}

export function measureBundle(folder: string) {
  let bytes = 0
  let gzip = 0
  const files: { arquivo: string; bytes: number; gzip: number }[] = []
  const anda = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) anda(path)
      else if (/\.(js|mjs|css)$/.test(name)) {
        const content = readFileSync(path)
        const z = gzipSync(content).length
        bytes += content.length
        gzip += z
        files.push({ arquivo: path.slice(folder.length + 1), bytes: content.length, gzip: z })
      }
    }
  }
  anda(folder)
  if (!files.length) throw new Error(`no .js or .css in ${folder}`)
  return { bytes, gzip, arquivos: files }
}

const ROUND_OF: Record<
  Exclude<PerformanceMetric, 'bundle-bytes' | 'bundle-gzip-bytes'>,
  keyof PerformanceRound
> = {
  'opening-ms': 'aberturaMs',
  'typing-ms': 'digitacaoMs',
  'js-memory-bytes': 'memoriaJsBytes',
}

export function resumeRounds(rounds: PerformanceRound[]) {
  const summary = {} as Record<
    keyof typeof ROUND_OF,
    { mediana: number; min: number; max: number; espalhamento: number }
  >
  for (const [measure, field] of Object.entries(ROUND_OF) as [
    keyof typeof ROUND_OF,
    keyof PerformanceRound,
  ][]) {
    const values = rounds.map((r) => r[field])
    const v = variation(values)
    summary[measure] = {
      mediana: round(measure, median(values)),
      min: round(measure, v.min),
      max: round(measure, v.max),
      espalhamento: Math.round(v.espalhamento * 1000) / 1000,
    }
  }
  return summary
}

export async function performanceProof(o: {
  raiz: string
  contrato: ProjectContract
  saida: string
  descer: boolean
  ambiente?: string
  rodadas?: number
  chrome?: string
  semSandbox: boolean
}): Promise<number> {
  const { caminho, catraca: gravada } = readPerformanceRatchet(o.raiz, o.contrato)
  const { catraca, aviso } = environmentRatchet(gravada, o.ambiente)
  if (!o.contrato.proofs) throw new Error('broto.json needs "proofs" to measure performance.')
  const bundle = buildAndMeasureBundle(o.raiz, catraca)
  const rounds = await measurePerformance({
    endereco: o.contrato.proofs.address,
    raiz: o.raiz,
    rodadas: o.rodadas ?? catraca.rounds,
    abertura: catraca.opening,
    conversaLonga: catraca.longConversation,
    ...(o.contrato.proofs.beforeOpening ? { antesDeAbrir: o.contrato.proofs.beforeOpening } : {}),
    ...(o.chrome ? { chrome: o.chrome } : {}),
    semSandbox: o.semSandbox,
  })
  const summary = resumeRounds(rounds)
  const measures: Measures = {
    'opening-ms': summary['opening-ms'].mediana,
    'typing-ms': summary['typing-ms'].mediana,
    'js-memory-bytes': summary['js-memory-bytes'].mediana,
    'bundle-bytes': bundle.bytes,
    'bundle-gzip-bytes': bundle.gzip,
  }
  const comparison = comparePerformance(catraca, measures)
  const report = {
    quando: new Date().toISOString(),
    ambiente: o.ambiente ?? null,
    maquina: {
      plataforma: platform(),
      cpu: cpus()[0]?.model ?? '',
      nucleos: cpus().length,
      memoria: totalmem(),
    },
    medidas: measures,
    variacao: summary,
    rodadas: rounds,
    bundle,
    comparacao: comparison,
  }
  writeFileSync(join(o.saida, 'desempenho.json'), `${JSON.stringify(report, null, 2)}\n`)
  return concludeComparison({
    caminho,
    gravada,
    ambiente: o.ambiente,
    aviso,
    medidas: measures,
    comparacao: comparison,
    descer: o.descer,
  })
}

function buildAndMeasureBundle(root: string, ratchet: PerformanceRatchet) {
  const montou = Bun.spawnSync(['bash', '-lc', ratchet.bundle.build], {
    cwd: root,
    stdout: 'ignore',
    stderr: 'inherit',
  })
  if (montou.exitCode !== 0) throw new Error(`the bundle did not build: ${ratchet.bundle.build}`)
  return measureBundle(join(root, ratchet.bundle.folder))
}

function concludeComparison(o: {
  caminho: string
  gravada: PerformanceRatchet
  ambiente?: string | undefined
  aviso?: boolean
  medidas: Partial<Measures>
  comparacao: PerformanceComparison[]
  descer: boolean
}): number {
  for (const c of o.comparacao)
    console.log(
      `${c.piorou ? 'WORSE' : c.melhorou ? 'better' : 'ok    '} ${c.medida.padEnd(18)} ${c.medido} (reference ${c.referencia}, limit ${Math.round(c.limite * 100) / 100})`,
    )
  const worses = o.comparacao.filter((c) => c.piorou)
  const where = o.ambiente ? `ambientes.${o.ambiente} of ${o.caminho}` : o.caminho
  if (worses.length && o.aviso) {
    console.log(
      `::warning title=performance on ${o.ambiente}::got worse beyond the margin in ${worses.map((c) => c.medida).join(', ')}. The environment still only warns; check whether it is noise or a new cost.`,
    )
    return 0
  }
  if (worses.length) {
    console.error(
      `\nPerformance got worse beyond the margin in ${worses.map((c) => c.medida).join(', ')}. Find the cause; raising the reference in ${where} needs a reason in the PR.`,
    )
    return 1
  }
  if (o.descer) {
    writeFileSync(
      o.caminho,
      `${JSON.stringify(lowerInEnvironment(o.gravada, o.ambiente, o.medidas), null, 2)}\n`,
    )
    console.log(`\nLower references saved in ${where}.`)
  }
  return 0
}

export function bundleProof(o: { raiz: string; contrato: ProjectContract; descer: boolean }): number {
  const { caminho, catraca } = readPerformanceRatchet(o.raiz, o.contrato)
  const bundle = buildAndMeasureBundle(o.raiz, catraca)
  const measures = { 'bundle-bytes': bundle.bytes, 'bundle-gzip-bytes': bundle.gzip }
  return concludeComparison({
    caminho,
    gravada: catraca,
    medidas: measures,
    comparacao: comparePerformance(catraca, measures),
    descer: o.descer,
  })
}
