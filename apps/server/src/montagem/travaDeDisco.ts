import type { Config } from '@broto/config'
import type { Banco } from '@broto/db'
import type { Motor } from '@broto/motor'
import { descreveErro } from '@broto/tipos'
import type { Central } from '../eventos'
import type { CentralMaquinas } from '../maquinas'
import type { Log } from '../observabilidade'
import type { Relogios } from '../relogios'
import type { lerDisco } from '../saude'
import { emGb, TravaDeDisco, textoDaTrava } from '../travaDeDisco'

export interface DepsTravaDeDisco {
  db: Banco
  cfg: Config
  central: Central
  log: Log
  motor: Motor
  maquinas: CentralMaquinas
  relogios: Relogios
  disco?: typeof lerDisco
}

export function criaTravaDeDisco({
  db,
  cfg,
  central,
  log,
  motor,
  maquinas,
  relogios,
  disco,
}: DepsTravaDeDisco) {
  const paraProcessosNoDisco = async () => {
    motor.processos.encerra()
    for (const w of db.todosWorkspaces())
      for (const m of db.maquinas(w.id)) {
        if (m.tipo !== 'servidor' || !maquinas.ligada(m.id)) continue
        for (const a of db.agentes(w.id)) {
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
  const travaDeDisco = new TravaDeDisco({
    ler: () => disco?.(cfg.DATA_DIR) ?? null,
    aoTravar: (livre) => {
      const paradas = motor.travar(textoDaTrava(livre))
      log.warn('disco quase cheio: agentes parados', { livre, paradas: paradas.length })
      for (const w of db.todosWorkspaces()) {
        db.registra({
          workspaceId: w.id,
          tipo: 'servidor.disco_travado',
          atorTipo: 'sistema',
          atorId: null,
          resumo: `Disk almost full (${emGb(livre)} free): agents stopped until space is freed`,
          dados: { livre, paradas: paradas.filter((e) => e.workspaceId === w.id).length },
        })
        central.avisa(w.id, { tipo: 'disco', ...travaDeDisco.estado })
      }
      paraProcessosNoDisco().catch((e) =>
        log.warn('stop processes on the disk lock', { erro: descreveErro(e) }),
      )
    },
    aoDestravar: (livre) => {
      log.info('disk has space again: agents resume', { livre })
      for (const w of db.todosWorkspaces()) {
        db.registra({
          workspaceId: w.id,
          tipo: 'servidor.disco_destravado',
          atorTipo: 'sistema',
          atorId: null,
          resumo: `Space is back (${emGb(livre)} free): agents resume from where they stopped`,
          dados: { livre },
        })
        central.avisa(w.id, { tipo: 'disco', ...travaDeDisco.estado })
      }
      motor.destravar()
    },
  })
  travaDeDisco.confere()
  relogios.aCada(() => travaDeDisco.confere(), 30_000)
  return travaDeDisco
}
