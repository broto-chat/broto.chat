import type { Config } from '@broto/config'
import type { Db } from '@broto/db'
import type { Motor } from '@broto/engine'
import { describeError } from '@broto/types'
import type { Central } from '../eventos'
import type { CentralMaquinas } from '../maquinas'
import type { Log } from '../observabilidade'
import type { Relogios } from '../relogios'
import type { lerDisco } from '../saude'
import { emGb, TravaDeDisco, textoDaTrava } from '../travaDeDisco'

export interface DiskLockDeps {
  db: Db
  cfg: Config
  central: Central
  log: Log
  motor: Motor
  maquinas: CentralMaquinas
  relogios: Relogios
  disco?: typeof lerDisco
}

export function createDiskLock({ db, cfg, central, log, motor, maquinas, relogios, disco }: DiskLockDeps) {
  const toProcessesInDisk = async () => {
    motor.processos.end()
    for (const w of db.allWorkspaces())
      for (const m of db.machines(w.id)) {
        if (m.tipo !== 'server' || !maquinas.ligada(m.id)) continue
        for (const a of db.agents(w.id)) {
          const r = await maquinas
            .pede<{ processos?: { id: string; estado: string }[] }>(
              m.id,
              { tipo: 'processo', agente: a.id, acao: 'listar' },
              10_000,
            )
            .catch(() => null)
          for (const p of r?.processos ?? [])
            if (p.estado === 'rodando')
              await maquinas
                .pede(m.id, { tipo: 'processo', agente: a.id, acao: 'parar', id: p.id }, 10_000)
                .catch(() => null)
        }
      }
  }
  const diskLock = new TravaDeDisco({
    ler: () => disco?.(cfg.DATA_DIR) ?? null,
    aoTravar: (free) => {
      const stopped = motor.lock(textoDaTrava(free))
      log.warn('disco quase cheio: agentes parados', { livre: free, paradas: stopped.length })
      for (const w of db.allWorkspaces()) {
        db.register({
          workspaceId: w.id,
          tipo: 'servidor.disco_travado',
          atorTipo: 'system',
          atorId: null,
          resumo: `Disk almost full (${emGb(free)} free): agents stopped until space is freed`,
          dados: { livre: free, paradas: stopped.filter((e) => e.workspaceId === w.id).length },
        })
        central.avisa(w.id, { tipo: 'disco', ...diskLock.estado })
      }
      toProcessesInDisk().catch((e) =>
        log.warn('stop processes on the disk lock', { erro: describeError(e) }),
      )
    },
    aoDestravar: (free) => {
      log.info('disk has space again: agents resume', { livre: free })
      for (const w of db.allWorkspaces()) {
        db.register({
          workspaceId: w.id,
          tipo: 'servidor.disco_destravado',
          atorTipo: 'system',
          atorId: null,
          resumo: `Space is back (${emGb(free)} free): agents resume from where they stopped`,
          dados: { livre: free },
        })
        central.avisa(w.id, { tipo: 'disco', ...diskLock.estado })
      }
      motor.unlock()
    },
  })
  diskLock.confere()
  relogios.aCada(() => diskLock.confere(), 30_000)
  return diskLock
}
