import type { HealthResponse } from '@broto/types'
import { screenLocale } from '@broto/types'
import { useT } from '../../../common/i18n'

function Meter({ label, part, text }: { label: string; part: number; text: string }) {
  const p = Math.max(0, Math.min(100, part * 100))
  return (
    <div className="medidor">
      <span className="medidor-rotulo">{label}</span>
      <span className="medidor-texto">{text}</span>
      <span className={`barra-uso ${p >= 85 ? 'quase' : ''}`} aria-hidden="true">
        <span style={{ width: `${p}%` }} />
      </span>
    </div>
  )
}

export function MachineMeters({ health }: { health: HealthResponse }) {
  const { t } = useT()
  const gb = (n: number, digits: number) =>
    n.toLocaleString(screenLocale(), { maximumFractionDigits: digits })
  return (
    <div className="medidores">
      <Meter
        label={t('settings.machines.health.cpu')}
        part={health.carga}
        text={`${Math.round(health.carga * 100)}%`}
      />
      <Meter
        label={t('settings.machines.health.memory')}
        part={health.memoriaUsadaMb / health.memoriaMb}
        text={t('settings.machines.health.ofGb', {
          usado: gb(health.memoriaUsadaMb / 1024, 1),
          total: gb(health.memoriaMb / 1024, 0),
        })}
      />
      {health.disco && (
        <Meter
          label={t('settings.machines.health.disk')}
          part={health.disco.usadoGb / health.disco.totalGb}
          text={t('settings.machines.health.ofGb', {
            usado: gb(health.disco.usadoGb, 1),
            total: gb(health.disco.totalGb, 0),
          })}
        />
      )}
    </div>
  )
}
