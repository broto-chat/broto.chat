import { existsSync } from 'node:fs'
import type { Db } from '@broto/db'
import { runWithLimits } from './command'
import type { EngineMachines } from './engine/base'
import type { DepsHousekeeping } from './engineHousekeeping'
import { agentFolder } from './tools/common'

const SYSTEM_PATH = '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin'

const HOUSEKEEPING_LIMITS = { segundos: 120, maxSaidaKb: 256 }

export function runAgentInFolder(o: {
  db: Db
  dataDir: string
  maquinas?: Pick<EngineMachines, 'enabled' | 'request'>
}): DepsHousekeeping['roda'] {
  return async (agent, command) => {
    const limit = HOUSEKEEPING_LIMITS
    if (agent.maquinaId) {
      const m = o.db.machine(agent.maquinaId)
      if (!o.maquinas?.enabled(agent.maquinaId) || /^win/i.test(m?.sistema?.so ?? '')) return null
      const r = await o.maquinas.request<{ codigo: number; saida: string }>(
        agent.maquinaId,
        { tipo: 'exec', agente: agent.id, comando: command, env: {}, ...limit },
        (limit.segundos + 15) * 1000,
      )
      return { codigo: r.codigo, saida: r.saida }
    }
    if (process.platform === 'win32') return null
    const folder = agentFolder(o.dataDir, agent.id)
    if (!existsSync(folder)) return { codigo: 0, saida: '' }
    const r = await runWithLimits(
      ['sh', '-c', command],
      { cwd: folder, env: { PATH: SYSTEM_PATH, HOME: folder, LANG: 'C' } },
      limit,
    )
    return { codigo: r.codigo, saida: r.saida }
  }
}
