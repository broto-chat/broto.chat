import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import {
  type Achado,
  ARQUIVO_CONTRATO,
  achadosDaSaida,
  argvDaRegra,
  CATRACA_PADRAO,
  type Catraca,
  type ContratoProjeto,
  catracaInicial,
  comandoDaProva,
  comparaCatraca,
  contaAchados,
  desceCatraca,
  falhasDaProva,
  relatorioDasRegras,
  totalDaCatraca,
  validaContrato,
} from '../packages/tipos/src/contrato'

export interface ResultadoPortao {
  nome: string
  ok: boolean
  segundos: number
  saida: string
}

export function leContrato(raiz: string): ContratoProjeto {
  const caminho = join(raiz, ARQUIVO_CONTRATO)
  const v = validaContrato(JSON.parse(readFileSync(caminho, 'utf8')), { exigeExemplos: true })
  if (!v.ok) throw new Error(`invalid broto.json:\n${v.erros.map((e) => `- ${e}`).join('\n')}`)
  return v.contrato
}

export function rodaRegras(raiz: string, contrato: ContratoProjeto): Achado[] {
  const achados: Achado[] = []
  for (const r of contrato.regras) {
    const p = Bun.spawnSync(argvDaRegra(r), { cwd: raiz, stdout: 'pipe', stderr: 'pipe' })
    const gitGrepNaoAchou = p.exitCode === 1
    if (p.exitCode !== 0 && !gitGrepNaoAchou) throw new Error(`regra ${r.id}: ${p.stderr.toString().trim()}`)
    achados.push(...achadosDaSaida(r, p.stdout.toString()))
  }
  return achados
}

export async function provaRegras(contrato: ContratoProjeto): Promise<string[]> {
  const falhas = await Promise.all(
    contrato.regras.map(async (r) => {
      const p = Bun.spawn(['sh', '-c', comandoDaProva(r)], { stdout: 'pipe', stderr: 'pipe' })
      return falhasDaProva(r, await new Response(p.stdout).text())
    }),
  )
  return falhas.flat()
}

export function leCatraca(raiz: string, contrato: ContratoProjeto): Catraca {
  const caminho = join(raiz, contrato.catraca ?? CATRACA_PADRAO)
  return existsSync(caminho) ? (JSON.parse(readFileSync(caminho, 'utf8')) as Catraca) : {}
}

function gravaCatraca(raiz: string, contrato: ContratoProjeto, c: Catraca) {
  const caminho = join(raiz, contrato.catraca ?? CATRACA_PADRAO)
  mkdirSync(dirname(caminho), { recursive: true })
  writeFileSync(caminho, `${JSON.stringify(c, null, 2)}\n`)
}

async function rodaPortoes(raiz: string, contrato: ContratoProjeto): Promise<ResultadoPortao[]> {
  const out: ResultadoPortao[] = []
  for (const p of contrato.portoes) {
    const t0 = performance.now()
    const proc = Bun.spawn(['bash', '-lc', p.comando], { cwd: raiz, stdout: 'pipe', stderr: 'pipe' })
    const limite = setTimeout(() => proc.kill(), (p.segundos ?? 600) * 1000)
    const [so, se, codigo] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ])
    clearTimeout(limite)
    const saida = `${so}${se}`.trim()
    out.push({
      nome: p.nome,
      ok: codigo === 0,
      segundos: Math.round((performance.now() - t0) / 1000),
      saida: saida.slice(-4000),
    })
  }
  return out
}

if (import.meta.main) {
  const { values: o } = parseArgs({
    options: {
      portoes: { type: 'boolean' },
      descer: { type: 'boolean' },
      adotar: { type: 'string' },
      json: { type: 'boolean' },
      raiz: { type: 'string' },
    },
  })
  const raiz = resolve(o.raiz ?? join(import.meta.dir, '..'))
  let contrato: ContratoProjeto
  try {
    contrato = leContrato(raiz)
  } catch (e) {
    console.error((e as Error).message)
    process.exit(2)
  }
  const falhasDasProvas = await provaRegras(contrato)
  if (falhasDasProvas.length) {
    console.error(
      `A rule that does not prove what it says does not enter the contract:\n${falhasDasProvas.map((f) => `- ${f}`).join('\n')}\nFix the pattern or the examples in broto.json.`,
    )
    process.exit(2)
  }
  const achados = rodaRegras(raiz, contrato)
  const atual = contaAchados(contrato.regras, achados)
  let guardada = leCatraca(raiz, contrato)

  if (o.adotar) {
    if (!contrato.regras.some((r) => r.id === o.adotar)) {
      console.error(`There is no rule "${o.adotar}" in broto.json.`)
      process.exit(2)
    }
    guardada = { ...guardada, [o.adotar]: catracaInicial(atual)[o.adotar] ?? {} }
    gravaCatraca(raiz, contrato, desceCatraca(guardada, atual, contrato.regras))
    console.log(
      `Rule ${o.adotar} adopted with ${totalDaCatraca({ x: guardada[o.adotar] ?? {} })} occurrence(s) in the ratchet.`,
    )
    process.exit(0)
  }

  const comp = comparaCatraca(guardada, atual)
  if (o.descer && !comp.piorou.length) {
    guardada = desceCatraca(guardada, atual, contrato.regras)
    gravaCatraca(raiz, contrato, guardada)
  }
  const final = o.descer ? comparaCatraca(guardada, atual) : comp
  const portoes = o.portoes ? await rodaPortoes(raiz, contrato) : []
  const falhou = portoes.filter((p) => !p.ok)

  if (o.json) {
    console.log(
      JSON.stringify(
        { piorou: final.piorou, melhorou: final.melhorou, achados: achados.length, portoes },
        null,
        2,
      ),
    )
  } else {
    const rel = relatorioDasRegras(contrato.regras, final, achados)
    if (rel) console.error(`${rel}\n`)
    if (final.melhorou.length)
      console.error(
        `The ratchet is above the code in ${final.melhorou.length} file(s). Run "bun run verificar --descer" and include broto.catraca.json.`,
      )
    for (const p of portoes) console.log(`${p.ok ? 'passed' : 'failed'}  ${p.nome} (${p.segundos} s)`)
    for (const p of falhou) console.error(`\n${p.nome}:\n${p.saida}`)
    if (!rel && !final.melhorou.length && !falhou.length)
      console.log(
        `Contract up to date: ${contrato.regras.length} rules, ${totalDaCatraca(guardada)} old occurrence(s) in the ratchet.`,
      )
  }
  process.exit(final.piorou.length || final.melhorou.length || falhou.length ? 1 : 0)
}
