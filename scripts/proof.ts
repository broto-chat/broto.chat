import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { explore } from '../packages/engine/src/explorer'
import { type MapFunction, validateMap } from '../packages/types/src/contract'
import { bundleProof, performanceProof } from './performance-proof'
import { pilotingProof } from './piloting-proof'
import { waitForServer } from './server-proof'
import { readContract } from './verify'

export async function takeProofs(
  root: string,
  functions: MapFunction[],
  address: string,
  output: string,
  beforeOpen?: string,
  clicks = 0,
) {
  const chromeLocalWithoutProxy = ['127.0.0.1', process.env.NO_PROXY]
  process.env.NO_PROXY = chromeLocalWithoutProxy.filter(Boolean).join(',')
  return explore({
    endereco: address,
    funcoes: functions,
    saida: output,
    raiz: root,
    cliques: clicks,
    ...(beforeOpen ? { antesDeAbrir: beforeOpen } : {}),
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
  const root = resolve(o.raiz ?? join(import.meta.dir, '..'))
  const contract = readContract(root)
  if (o.bundle) process.exit(bundleProof({ raiz: root, contrato: contract, descer: !!o.descer }))
  if (!contract.map || !contract.proofs) {
    console.error('broto.json needs "map" and "proofs" to take proofs.')
    process.exit(2)
  }
  const v = validateMap(JSON.parse(readFileSync(join(root, contract.map), 'utf8')))
  if (!v.ok) {
    console.error(`Invalid function map:\n${v.erros.join('\n')}`)
    process.exit(2)
  }
  const chosen = o.funcao?.length ? o.funcao : o.todas ? [] : (contract.proofs.functions ?? [])
  const unknown = chosen.filter((id) => !v.mapa.funcoes.some((f) => f.id === id))
  if (unknown.length) {
    console.error(`Not in the map: ${unknown.join(', ')}`)
    process.exit(2)
  }
  const functions = chosen.length ? v.mapa.funcoes.filter((f) => chosen.includes(f.id)) : v.mapa.funcoes
  if (contract.proofs.build && !o['sem-construir']) {
    const b = Bun.spawnSync(['bash', '-lc', contract.proofs.build], {
      cwd: root,
      stdout: 'ignore',
      stderr: 'inherit',
    })
    if (b.exitCode !== 0) process.exit(1)
  }
  const server = contract.proofs.start
    ? Bun.spawn(['bash', '-lc', contract.proofs.start], { cwd: root, stdout: 'ignore', stderr: 'ignore' })
    : null
  const output = resolve(root, o.saida ?? 'prova')
  const browser = {
    ...(process.env.CHROME ? { chrome: process.env.CHROME } : {}),
    semSandbox: !!process.env.CI,
  }
  process.env.NO_PROXY = ['127.0.0.1', process.env.NO_PROXY].filter(Boolean).join(',')
  mkdirSync(output, { recursive: true })
  try {
    if (server) await waitForServer({ endereco: contract.proofs.address, servidor: server })
    if (o.desempenho || o.descer) {
      process.exitCode = await performanceProof({
        raiz: root,
        contrato: contract,
        saida: output,
        descer: !!o.descer,
        ...(o.ambiente ? { ambiente: o.ambiente } : {}),
        ...(o.rodadas ? { rodadas: Number(o.rodadas) } : {}),
        ...browser,
      })
    } else if (o.pilotar) {
      process.exitCode = await pilotingProof({
        raiz: root,
        provas: contract.proofs,
        funcoes: functions,
        saida: output,
        ...browser,
      })
    } else {
      const shots = await takeProofs(
        root,
        functions,
        contract.proofs.address,
        output,
        contract.proofs.beforeOpening,
        o.cliques ? Number(o.cliques) : 0,
      )
      writeFileSync(join(output, 'relatorio.json'), `${JSON.stringify(shots, null, 2)}\n`)
      const withError = shots.filter((t) => t.erros.length)
      console.log(`${shots.length} screenshots of ${functions.length} functions in ${output}`)
      for (const t of withError)
        console.error(`\n${t.funcao} (${t.tela}, ${t.tema}):\n  ${t.erros.join('\n  ')}`)
      process.exitCode = withError.length ? 1 : 0
    }
  } finally {
    server?.kill()
  }
}
