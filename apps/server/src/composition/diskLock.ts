import type { Config } from '@broto/config'
import type { Db } from '@broto/db'
import type { Motor } from '@broto/engine'
import { describeError } from '@broto/types'
import type { Clocks } from '../clocks'
import { DiskLock, inGb, lockText } from '../diskLock'
import type { Central } from '../events'
import type { readDisk } from '../health'
import type { CentralMachines } from '../machines'
import type { Log } from '../observability'

export interface DiskLockDeps {
  db: Db
  cfg: Config
  central: Central
  log: Log
  motor: Motor
  maquinas: CentralMachines
  relogios: Clocks
  disco?: typeof readDisk
}

export function createDiskLock({ db, cfg, central, log, motor, maquinas, relogios, disco }: DiskLockDeps) {
  const toProcessesInDisk = async () => {
    motor.processos.end()
    for (const w of db.allWorkspaces())
      for (const m of db.machines(w.id)) {
        if (m.tipo !== 'server' || !maquinas.enabled(m.id)) continue
        for (const a of db.agents(w.id)) {
          const r = await maquinas
            .request<{ processos?: { id: string; estado: string }[] }>(
              m.id,
              { tipo: 'processo', agente: a.id, acao: 'listar' },
              10_000,
            )
            .catch(() => null)
          for (const p of r?.processos ?? [])
            if (p.estado === 'rodando')
              await maquinas
                .request(m.id, { tipo: 'processo', agente: a.id, acao: 'parar', id: p.id }, 10_000)
                .catch(() => null)
        }
      }
  }
  const diskLock = new DiskLock({
    ler: () => disco?.(cfg.DATA_DIR) ?? null,
    aoTravar: (free) => {
      const stopped = motor.lock(lockText(free))
      log.warn('disco quase cheio: agentes parados', { livre: free, paradas: stopped.length })
      for (const w of db.allWorkspaces()) {
        db.register({
          workspaceId: w.id,
          tipo: 'servidor.disco_travado',
          atorTipo: 'system',
          atorId: null,
          resumo: `Disk almost full (${inGb(free)} free): agents stopped until space is freed`,
          dados: { livre: free, paradas: stopped.filter((e) => e.workspaceId === w.id).length },
        })
        central.notify(w.id, { tipo: 'disco', ...diskLock.estado })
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
          resumo: `Space is back (${inGb(free)} free): agents resume from where they stopped`,
          dados: { livre: free },
        })
        central.notify(w.id, { tipo: 'disco', ...diskLock.estado })
      }
      motor.unlock()
    },
  })
  diskLock.check()
  relogios.aCada(() => diskLock.check(), 30_000)
  return diskLock
}
