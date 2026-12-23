import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pilota, type ResultadoPilotagem } from '../packages/motor/src/piloto'
import type { FuncaoDoMapa, ProvasContrato } from '../packages/tipos/src/contrato'

export async function provaDePilotagem(o: {
  raiz: string
  provas: ProvasContrato
  funcoes: FuncaoDoMapa[]
  saida: string
  chrome?: string
  semSandbox: boolean
}): Promise<number> {
  const sem = o.funcoes.filter((f) => !f.pilotagem)
  if (sem.length) {
    console.error(`No piloting in the map: ${sem.map((f) => f.id).join(', ')}`)
    return 2
  }
  const resultados: ResultadoPilotagem[] = []
  for (const funcao of o.funcoes) {
    const r = await pilota({
      endereco: o.provas.endereco,
      raiz: o.raiz,
      funcao,
      saida: join(o.saida, 'pilotagem'),
      ...(o.provas.antesDeAbrir ? { antesDeAbrir: o.provas.antesDeAbrir } : {}),
      ...(o.chrome ? { chrome: o.chrome } : {}),
      semSandbox: o.semSandbox,
    })
    resultados.push(r)
    console.log(`${r.ok ? 'ok    ' : 'FAILED'} ${funcao.id}: ${r.comoChegar.join(' › ')}`)
    for (const p of r.passos)
      console.log(`  ${p.ok ? '·' : '✗'} ${p.passo} (${p.ms} ms)${p.erro ? `: ${p.erro}` : ''}`)
    console.log(
      `  ${r.efeito.ok ? '·' : '✗'} effect: ${r.efeito.oQue}${r.efeito.faltou.length ? ` (missing ${r.efeito.faltou.join(', ')})` : ''}`,
    )
    for (const e of r.erros) console.error(`  error: ${e}`)
  }
  writeFileSync(join(o.saida, 'pilotagem.json'), `${JSON.stringify(resultados, null, 2)}\n`)
  return resultados.every((r) => r.ok) ? 0 : 1
}
