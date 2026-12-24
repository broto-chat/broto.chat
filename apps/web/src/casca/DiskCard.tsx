import type { DiskFree } from '@broto/types/versions'
import { useState } from 'react'
import { pede } from '../cliente/api'
import { go } from '../cliente/route'
import { currentLanguage, useT } from '../comum/i18n'
import { useLoad } from '../ganchos/load'
import { usePreference } from '../ganchos/preference'
import { useInterval } from '../ganchos/time'
import { Icon } from '../primitivas/Icon'

const FIVE_MINUTES = 5 * 60_000

export const inGb = (b: number) =>
  `${(b / 1024 ** 3).toLocaleString(currentLanguage(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} GB`

export function DiskCard({ ws }: { ws: string }) {
  const { t } = useT()
  const [disk, setDisk] = useState<DiskFree | null>(null)
  const [withoutAccess, setWithoutAccess] = useState(false)
  const [dismissed, setDismissed] = usePreference('disco-quase-cheio-dispensado', false)
  const read = () =>
    pede<DiskFree | null>('GET', '/server/disk/free')
      .then((d) => {
        setDisk(d)
        if (d?.nivel === 'ok' && dismissed) setDismissed(false)
      })
      .catch(() => setWithoutAccess(true))
  useLoad(read, [])
  useInterval(read, withoutAccess ? null : FIVE_MINUTES)
  if (!disk || disk.nivel !== 'quase' || dismissed) return null
  const used = disk.total - disk.livre
  const percent = Math.min(100, Math.floor((used / disk.total) * 100))
  return (
    <section className="cartao-disco" aria-label={t('shell.disk.almostFull')}>
      <svg className="cartao-disco-anel" viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="15.5" pathLength="100" className="cartao-disco-fundo" />
        <circle
          cx="18"
          cy="18"
          r="15.5"
          pathLength="100"
          className="cartao-disco-uso"
          strokeDasharray={`${percent} 100`}
        />
        <text x="18" y="21.5" textAnchor="middle">
          {percent}%
        </text>
      </svg>
      <div className="cartao-disco-textos">
        <strong>{t('shell.disk.almostFull')}</strong>
        <span>{t('shell.disk.free', { free: inGb(disk.livre), total: inGb(disk.total) })}</span>
        <button
          type="button"
          className="botao botao-secundario botao-p"
          onClick={() => go(`/w/${ws}/ajustes/servidor`)}
        >
          {t('shell.disk.seeWhat')}
        </button>
      </div>
      <button
        type="button"
        className="cartao-disco-fecha"
        aria-label={t('shell.disk.hide')}
        title={t('shell.disk.hide')}
        onClick={() => setDismissed(true)}
      >
        <Icon nome="x" tamanho={13} />
      </button>
    </section>
  )
}
