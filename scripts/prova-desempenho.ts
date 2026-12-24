import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { cpus, platform, totalmem } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { measurePerformance, type PerformanceRound } from '../packages/engine/src/pilot'
import { DEFAULT_PERFORMANCE, type ProjectContract } from '../packages/types/src/contract'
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

export function leCatracaDesempenho(raiz: string, contrato: ProjectContract) {
  const caminho = join(raiz, contrato.desempenho ?? DEFAULT_PERFORMANCE)
  const v = validatePerformanceRatchet(JSON.parse(readFileSync(caminho, 'utf8')))
  if (!v.ok) throw new Error(`${caminho} invalid:\n${v.erros.map((e) => `- ${e}`).join('\n')}`)
  return { caminho, catraca: v.catraca }
}

export function medeBundle(pasta: string) {
  let bytes = 0
  let gzip = 0
  const arquivos: { arquivo: string; bytes: number; gzip: number }[] = []
  const anda = (dir: string) => {
    for (const nome of readdirSync(dir).sort()) {
      const caminho = join(dir, nome)
      if (statSync(caminho).isDirectory()) anda(caminho)
      else if (/\.(js|mjs|css)$/.test(nome)) {
        const conteudo = readFileSync(caminho)
        const z = gzipSync(conteudo).length
        bytes += conteudo.length
        gzip += z
        arquivos.push({ arquivo: caminho.slice(pasta.length + 1), bytes: conteudo.length, gzip: z })
      }
    }
  }
  anda(pasta)
  if (!arquivos.length) throw new Error(`no .js or .css in ${pasta}`)
  return { bytes, gzip, arquivos }
}

const DA_RODADA: Record<
  Exclude<PerformanceMetric, 'bundle-bytes' | 'bundle-gzip-bytes'>,
  keyof PerformanceRound
> = {
  'abertura-ms': 'aberturaMs',
  'digitacao-ms': 'digitacaoMs',
  'memoria-js-bytes': 'memoriaJsBytes',
}

export function resumeRodadas(rodadas: PerformanceRound[]) {
  const resumo = {} as Record<
    keyof typeof DA_RODADA,
    { mediana: number; min: number; max: number; espalhamento: number }
  >
  for (const [medida, campo] of Object.entries(DA_RODADA) as [
    keyof typeof DA_RODADA,
    keyof PerformanceRound,
  ][]) {
    const valores = rodadas.map((r) => r[campo])
    const v = variation(valores)
    resumo[medida] = {
      mediana: round(medida, median(valores)),
      min: round(medida, v.min),
      max: round(medida, v.max),
      espalhamento: Math.round(v.espalhamento * 1000) / 1000,
    }
  }
  return resumo
}

export async function provaDeDesempenho(o: {
  raiz: string
  contrato: ProjectContract
  saida: string
  descer: boolean
  ambiente?: string
  rodadas?: number
  chrome?: string
  semSandbox: boolean
}): Promise<number> {
  const { caminho, catraca: gravada } = leCatracaDesempenho(o.raiz, o.contrato)
  const { catraca, aviso } = environmentRatchet(gravada, o.ambiente)
  if (!o.contrato.provas) throw new Error('broto.json needs "provas" to measure performance.')
  const bundle = montaEMedeBundle(o.raiz, catraca)
  const rodadas = await measurePerformance({
    endereco: o.contrato.provas.endereco,
    raiz: o.raiz,
    rodadas: o.rodadas ?? catraca.rodadas,
    abertura: catraca.abertura,
    conversaLonga: catraca.conversaLonga,
    ...(o.contrato.provas.antesDeAbrir ? { antesDeAbrir: o.contrato.provas.antesDeAbrir } : {}),
    ...(o.chrome ? { chrome: o.chrome } : {}),
    semSandbox: o.semSandbox,
  })
  const resumo = resumeRodadas(rodadas)
  const medidas: Measures = {
    'abertura-ms': resumo['abertura-ms'].mediana,
    'digitacao-ms': resumo['digitacao-ms'].mediana,
    'memoria-js-bytes': resumo['memoria-js-bytes'].mediana,
    'bundle-bytes': bundle.bytes,
    'bundle-gzip-bytes': bundle.gzip,
  }
  const comparacao = comparePerformance(catraca, medidas)
  const relatorio = {
    quando: new Date().toISOString(),
    ambiente: o.ambiente ?? null,
    maquina: {
      plataforma: platform(),
      cpu: cpus()[0]?.model ?? '',
      nucleos: cpus().length,
      memoria: totalmem(),
    },
    medidas,
    variacao: resumo,
    rodadas,
    bundle,
    comparacao,
  }
  writeFileSync(join(o.saida, 'desempenho.json'), `${JSON.stringify(relatorio, null, 2)}\n`)
  return concluiComparacao({
    caminho,
    gravada,
    ambiente: o.ambiente,
    aviso,
    medidas,
    comparacao,
    descer: o.descer,
  })
}

function montaEMedeBundle(raiz: string, catraca: PerformanceRatchet) {
  const montou = Bun.spawnSync(['bash', '-lc', catraca.bundle.construir], {
    cwd: raiz,
    stdout: 'ignore',
    stderr: 'inherit',
  })
  if (montou.exitCode !== 0) throw new Error(`the bundle did not build: ${catraca.bundle.construir}`)
  return medeBundle(join(raiz, catraca.bundle.pasta))
}

function concluiComparacao(o: {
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
  const piores = o.comparacao.filter((c) => c.piorou)
  const onde = o.ambiente ? `ambientes.${o.ambiente} of ${o.caminho}` : o.caminho
  if (piores.length && o.aviso) {
    console.log(
      `::warning title=performance on ${o.ambiente}::got worse beyond the margin in ${piores.map((c) => c.medida).join(', ')}. The environment still only warns; check whether it is noise or a new cost.`,
    )
    return 0
  }
  if (piores.length) {
    console.error(
      `\nPerformance got worse beyond the margin in ${piores.map((c) => c.medida).join(', ')}. Find the cause; raising the reference in ${onde} needs a reason in the PR.`,
    )
    return 1
  }
  if (o.descer) {
    writeFileSync(
      o.caminho,
      `${JSON.stringify(lowerInEnvironment(o.gravada, o.ambiente, o.medidas), null, 2)}\n`,
    )
    console.log(`\nLower references saved in ${onde}.`)
  }
  return 0
}

export function provaDoBundle(o: { raiz: string; contrato: ProjectContract; descer: boolean }): number {
  const { caminho, catraca } = leCatracaDesempenho(o.raiz, o.contrato)
  const bundle = montaEMedeBundle(o.raiz, catraca)
  const medidas = { 'bundle-bytes': bundle.bytes, 'bundle-gzip-bytes': bundle.gzip }
  return concluiComparacao({
    caminho,
    gravada: catraca,
    medidas,
    comparacao: comparePerformance(catraca, medidas),
    descer: o.descer,
  })
}
