import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { explora } from '../packages/motor/src/explorador'
import { type FuncaoDoMapa, validaMapa } from '../packages/tipos/src/contrato'
import { provaDeDesempenho, provaDoBundle } from './prova-desempenho'
import { provaDePilotagem } from './prova-pilotagem'
import { esperaOServidor } from './prova-servidor'
import { leContrato } from './verificar'

export async function tiraProvas(
  raiz: string,
  funcoes: FuncaoDoMapa[],
  endereco: string,
  saida: string,
  antesDeAbrir?: string,
  cliques = 0,
) {
  const chromeLocalSemProxy = ['127.0.0.1', process.env.NO_PROXY]
  process.env.NO_PROXY = chromeLocalSemProxy.filter(Boolean).join(',')
  return explora({
    endereco,
    funcoes,
    saida,
    raiz,
    cliques,
    ...(antesDeAbrir ? { antesDeAbrir } : {}),
    ...(process.env.CHROME ? { chrome: process.env.CHROME } : {}),
    semSandbox: !!process.env.CI,
  })
}

if (import.meta.main) {
  const { values: o } = parseArgs({
    options: {
      todas: { type: 'boolean' },
      funcao: { type: 'string', multiple: true },
      'sem-construir': { type: 'boolean' },
      cliques: { type: 'string' },
      saida: { type: 'string' },
      raiz: { type: 'string' },
      desempenho: { type: 'boolean' },
      descer: { type: 'boolean' },
      rodadas: { type: 'string' },
      pilotar: { type: 'boolean' },
      bundle: { type: 'boolean' },
      ambiente: { type: 'string' },
    },
  })
  const raiz = resolve(o.raiz ?? join(import.meta.dir, '..'))
  const contrato = leContrato(raiz)
  if (o.bundle) process.exit(provaDoBundle({ raiz, contrato, descer: !!o.descer }))
  if (!contrato.mapa || !contrato.provas) {
    console.error('O broto.json precisa de "mapa" e "provas" para tirar provas.')
    process.exit(2)
  }
  const v = validaMapa(JSON.parse(readFileSync(join(raiz, contrato.mapa), 'utf8')))
  if (!v.ok) {
    console.error(`Mapa de funções inválido:\n${v.erros.join('\n')}`)
    process.exit(2)
  }
  const escolhidas = o.funcao?.length ? o.funcao : o.todas ? [] : (contrato.provas.funcoes ?? [])
  const desconhecidas = escolhidas.filter((id) => !v.mapa.funcoes.some((f) => f.id === id))
  if (desconhecidas.length) {
    console.error(`Fora do mapa: ${desconhecidas.join(', ')}`)
    process.exit(2)
  }
  const funcoes = escolhidas.length ? v.mapa.funcoes.filter((f) => escolhidas.includes(f.id)) : v.mapa.funcoes
  if (contrato.provas.construir && !o['sem-construir']) {
    const b = Bun.spawnSync(['bash', '-lc', contrato.provas.construir], {
      cwd: raiz,
      stdout: 'ignore',
      stderr: 'inherit',
    })
    if (b.exitCode !== 0) process.exit(1)
  }
  const servidor = contrato.provas.iniciar
    ? Bun.spawn(['bash', '-lc', contrato.provas.iniciar], { cwd: raiz, stdout: 'ignore', stderr: 'ignore' })
    : null
  const saida = resolve(raiz, o.saida ?? 'prova')
  const navegador = {
    ...(process.env.CHROME ? { chrome: process.env.CHROME } : {}),
    semSandbox: !!process.env.CI,
  }
  process.env.NO_PROXY = ['127.0.0.1', process.env.NO_PROXY].filter(Boolean).join(',')
  mkdirSync(saida, { recursive: true })
  try {
    if (servidor) await esperaOServidor({ endereco: contrato.provas.endereco, servidor })
    if (o.desempenho || o.descer) {
      process.exitCode = await provaDeDesempenho({
        raiz,
        contrato,
        saida,
        descer: !!o.descer,
        ...(o.ambiente ? { ambiente: o.ambiente } : {}),
        ...(o.rodadas ? { rodadas: Number(o.rodadas) } : {}),
        ...navegador,
      })
    } else if (o.pilotar) {
      process.exitCode = await provaDePilotagem({
        raiz,
        provas: contrato.provas,
        funcoes,
        saida,
        ...navegador,
      })
    } else {
      const tiros = await tiraProvas(
        raiz,
        funcoes,
        contrato.provas.endereco,
        saida,
        contrato.provas.antesDeAbrir,
        o.cliques ? Number(o.cliques) : 0,
      )
      writeFileSync(join(saida, 'relatorio.json'), `${JSON.stringify(tiros, null, 2)}\n`)
      const comErro = tiros.filter((t) => t.erros.length)
      console.log(`${tiros.length} prints de ${funcoes.length} funções em ${saida}`)
      for (const t of comErro)
        console.error(`\n${t.funcao} (${t.tela}, ${t.tema}):\n  ${t.erros.join('\n  ')}`)
      process.exitCode = comErro.length ? 1 : 0
    }
  } finally {
    servidor?.kill()
  }
}
