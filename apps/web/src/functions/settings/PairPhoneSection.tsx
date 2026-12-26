import { useMemo, useState } from 'react'
import { api } from '../../client/api'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { count } from '../../common/pair'
import { useInterval } from '../../hooks/teamPackage'
import { Button } from '../../primitives/base'
import { qrMatrix } from './qr'

export function QrSvg({ texto, rotulo }: { texto: string; rotulo: string }) {
  const path = useMemo(() => {
    const m = qrMatrix(texto)
    let d = ''
    for (let y = 0; y < m.length; y++)
      for (let x = 0; x < m.length; x++) if (m[y]?.[x]) d += `M${x + 4} ${y + 4}h1v1h-1z`
    return { d, lado: m.length + 8 }
  }, [texto])
  return (
    <svg
      className="qr-celular"
      viewBox={`0 0 ${path.lado} ${path.lado}`}
      role="img"
      aria-label={rotulo}
      shapeRendering="crispEdges"
    >
      <rect width={path.lado} height={path.lado} fill="#fff" />
      <path d={path.d} fill="#000" />
    </svg>
  )
}

export const onlyInThisComputer = (url: string) => {
  try {
    const h = new URL(url).hostname
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1' || h.endsWith('.localhost')
  } catch {
    return false
  }
}

export function PairPhoneSection({ semTitulo = false }: { semTitulo?: boolean } = {}) {
  const { t } = useT()
  const [qr, setQr] = useState<{ url: string; ate: number } | null>(null)
  const [remaining, setRemaining] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [withoutScope, setWithoutScope] = useState(false)
  const ws = useAppState((e) => e.ws)

  useInterval(
    () => {
      if (!qr) return
      const s = Math.round((qr.ate - Date.now()) / 1000)
      setRemaining(s)
      if (s <= 0) setQr(null)
    },
    qr ? 1000 : null,
  )

  const request = async () => {
    setError('')
    setBusy(true)
    try {
      const r = await api.emiteParearCelular()
      if (onlyInThisComputer(r.url)) {
        setWithoutScope(true)
        return
      }
      setQr({ url: r.url, ate: Date.now() + r.validadeS * 1000 })
      setRemaining(r.validadeS)
    } catch (x) {
      setError((x as Error).message || t('settings.pairPhone.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="grupo-ajustes">
      {!semTitulo && <h3>{t('settings.pairPhone.title')}</h3>}
      <p className="discreto pequeno">{t('settings.pairPhone.hint')}</p>
      {qr ? (
        <div className="parear-qr">
          <QrSvg texto={qr.url} rotulo={t('settings.pairPhone.qrLabel')} />
          <p className="discreto pequeno" role="status">
            {t('settings.pairPhone.validFor', { tempo: count(remaining) })}
          </p>
          <Button pequeno tipo="fantasma" onClick={() => setQr(null)}>
            {t('settings.pairPhone.hide')}
          </Button>
        </div>
      ) : (
        <Button pequeno tipo="secundario" onClick={request} disabled={busy}>
          {busy ? t('settings.pairPhone.generating') : t('settings.pairPhone.show')}
        </Button>
      )}
      {withoutScope && (
        <div className="aviso-linha atencao" role="alert">
          {t('settings.pairPhone.unreachable')}{' '}
          {'brotoApp' in window && ws && (
            <button type="button" className="link-botao" onClick={() => go(`/w/${ws}/ajustes/computador`)}>
              {t('settings.pairPhone.openReach')}
            </button>
          )}
        </div>
      )}
      {error && (
        <p className="erro-texto" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
