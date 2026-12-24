import { useState } from 'react'
import { type DiskState, FULL_DISK_EVENT } from '../cliente/api'
import { currentLanguage, useT } from '../comum/i18n'
import { useEvent } from '../ganchos/event'
import { useLoad } from '../ganchos/load'
import { useNotices } from '../ganchos/notices'
import { useInterval } from '../ganchos/time'

const inGb = (b: number) =>
  `${(b / 1024 ** 3).toLocaleString(currentLanguage(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} GB`

async function check(): Promise<boolean | null> {
  try {
    const r = await fetch('/api/health', { cache: 'no-store' })
    const d = (await r.json()) as { disco?: { travado?: boolean } }
    return Boolean(d.disco?.travado)
  } catch {
    return null
  }
}

export function FullDisk() {
  const [disk, setDisk] = useState<DiskState | null>(null)

  useLoad(
    () =>
      check().then((t) => {
        if (t) setDisk((d) => d ?? { travado: true, livre: null })
      }),
    [],
  )
  useEvent('janela', FULL_DISK_EVENT, (ev) => setDisk((ev as CustomEvent<DiskState>).detail))
  useNotices((a) => {
    if (a.tipo === 'disco') setDisk(a.travado ? a : null)
  })

  useInterval(
    () =>
      check().then((x) => {
        if (x === false) setDisk(null)
      }),
    disk?.travado ? 20_000 : null,
  )

  if (!disk?.travado) return null
  return (
    <FullDiskCard
      disco={disk}
      conferir={() =>
        check().then((x) => {
          if (x === false) setDisk(null)
        })
      }
    />
  )
}

export function FullDiskCard({ disco, conferir }: { disco: DiskState; conferir: () => void }) {
  const { t } = useT()
  return (
    <div className="disco-cheio" role="alertdialog" aria-modal="true" aria-labelledby="disco-cheio-titulo">
      <div className="disco-cheio-cartao">
        <h2 id="disco-cheio-titulo">{t('shell.disk.full.title')}</h2>
        <p>
          {disco.livre !== null ? `${t('shell.disk.full.left', { free: inGb(disco.livre) })} ` : ''}
          {t('shell.disk.full.text')}
        </p>
        <p>{t('shell.disk.full.free', { free: inGb(disco.destravaCom ?? 3 * 1024 ** 3) })}</p>
        <button type="button" className="botao botao-secundario" onClick={conferir}>
          {t('shell.disk.full.check')}
        </button>
      </div>
    </div>
  )
}
