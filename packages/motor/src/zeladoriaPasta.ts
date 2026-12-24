import { existsSync } from 'node:fs'
import type { Db } from '@broto/db'
import { rodaComLimites } from './comando'
import { pastaDoAgente } from './ferramentas/comum'
import type { MaquinasDoMotor } from './motor/base'
import type { DepsZeladoria } from './zeladoriaMotor'

const PATH_DO_SISTEMA = '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin'

const LIMITES_DA_ZELADORIA = { segundos: 120, maxSaidaKb: 256 }

export function rodaNaPastaDoAgente(o: {
  db: Db
  dataDir: string
  maquinas?: Pick<MaquinasDoMotor, 'ligada' | 'pede'>
}): DepsZeladoria['roda'] {
  return async (agente, comando) => {
    const lim = LIMITES_DA_ZELADORIA
    if (agente.maquinaId) {
      const m = o.db.machine(agente.maquinaId)
      if (!o.maquinas?.ligada(agente.maquinaId) || /^win/i.test(m?.sistema?.so ?? '')) return null
      const r = await o.maquinas.pede<{ codigo: number; saida: string }>(
        agente.maquinaId,
        { tipo: 'exec', agente: agente.id, comando, env: {}, ...lim },
        (lim.segundos + 15) * 1000,
      )
      return { codigo: r.codigo, saida: r.saida }
    }
    if (process.platform === 'win32') return null
    const pasta = pastaDoAgente(o.dataDir, agente.id)
    if (!existsSync(pasta)) return { codigo: 0, saida: '' }
    const r = await rodaComLimites(
      ['sh', '-c', comando],
      { cwd: pasta, env: { PATH: PATH_DO_SISTEMA, HOME: pasta, LANG: 'C' } },
      lim,
    )
    return { codigo: r.codigo, saida: r.saida }
  }
}
