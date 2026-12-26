import type { HealthResponse } from '@broto/types'
import { screenLocale } from '@broto/types'
import { useT } from '../../../common/i18n'

function Meter({ rotulo, parte, texto }: { rotulo: string; parte: number; texto: string }) {
  const p = Math.max(0, Math.min(100, parte * 100))
  return (
    <div className="medidor">
      <span className="medidor-rotulo">{rotulo}</span>
      <span className="medidor-texto">{texto}</span>
      <span className={`barra-uso ${p >= 85 ? 'quase' : ''}`} aria-hidden="true">
        <span style={{ width: `${p}%` }} />
      </span>
    </div>
  )
}

export function MachineMeters({ saude }: { saude: HealthResponse }) {
  const { t } = useT()
  const gb = (n: number, digits: number) =>
    n.toLocaleString(screenLocale(), { maximumFractionDigits: digits })
  return (
    <div className="medidores">
      <Meter
        rotulo={t('settings.machines.health.cpu')}
        parte={saude.carga}
        texto={`${Math.round(saude.carga * 100)}%`}
      />
      <Meter
        rotulo={t('settings.machines.health.memory')}
        parte={saude.memoriaUsadaMb / saude.memoriaMb}
        texto={t('settings.machines.health.ofGb', {
          usado: gb(saude.memoriaUsadaMb / 1024, 1),
          total: gb(saude.memoriaMb / 1024, 0),
        })}
      />
      {saude.disco && (
        <Meter
          rotulo={t('settings.machines.health.disk')}
          parte={saude.disco.usadoGb / saude.disco.totalGb}
          texto={t('settings.machines.health.ofGb', {
            usado: gb(saude.disco.usadoGb, 1),
            total: gb(saude.disco.totalGb, 0),
          })}
        />
      )}
    </div>
  )
}
