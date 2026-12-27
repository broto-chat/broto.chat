import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { drive, type PilotingResult } from '../packages/engine/src/pilot'
import type { ContractProofs, MapFunction } from '../packages/types/src/contract'

export async function pilotingProof(o: {
  raiz: string
  provas: ContractProofs
  funcoes: MapFunction[]
  saida: string
  chrome?: string
  semSandbox: boolean
}): Promise<number> {
  const without = o.funcoes.filter((f) => !f.pilotagem)
  if (without.length) {
    console.error(`No piloting in the map: ${without.map((f) => f.id).join(', ')}`)
    return 2
  }
  const results: PilotingResult[] = []
  for (const fn of o.funcoes) {
    const r = await drive({
      endereco: o.provas.address,
      raiz: o.raiz,
      funcao: fn,
      saida: join(o.saida, 'pilotagem'),
      ...(o.provas.beforeOpening ? { antesDeAbrir: o.provas.beforeOpening } : {}),
      ...(o.chrome ? { chrome: o.chrome } : {}),
      semSandbox: o.semSandbox,
    })
    results.push(r)
    console.log(`${r.ok ? 'ok    ' : 'FAILED'} ${fn.id}: ${r.comoChegar.join(' › ')}`)
    for (const p of r.passos)
      console.log(`  ${p.ok ? '·' : '✗'} ${p.passo} (${p.ms} ms)${p.erro ? `: ${p.erro}` : ''}`)
    console.log(
      `  ${r.efeito.ok ? '·' : '✗'} effect: ${r.efeito.oQue}${r.efeito.faltou.length ? ` (missing ${r.efeito.faltou.join(', ')})` : ''}`,
    )
    for (const e of r.erros) console.error(`  error: ${e}`)
  }
  writeFileSync(join(o.saida, 'pilotagem.json'), `${JSON.stringify(results, null, 2)}\n`)
  return results.every((r) => r.ok) ? 0 : 1
}
