import { useMemo, useState } from 'react'
import { api } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { contagem } from '../../comum/parear'
import { useIntervalo } from '../../ganchos/tempo'
import { Botao } from '../../primitivas/base'
import { matrizQr } from './qr'

export function QrSvg({ texto, rotulo }: { texto: string; rotulo: string }) {
  const caminho = useMemo(() => {
    const m = matrizQr(texto)
    let d = ''
    for (let y = 0; y < m.length; y++)
      for (let x = 0; x < m.length; x++) if (m[y]?.[x]) d += `M${x + 4} ${y + 4}h1v1h-1z`
    return { d, lado: m.length + 8 }
  }, [texto])
  return (
    <svg
      className="qr-celular"
      viewBox={`0 0 ${caminho.lado} ${caminho.lado}`}
      role="img"
      aria-label={rotulo}
      shapeRendering="crispEdges"
    >
      <rect width={caminho.lado} height={caminho.lado} fill="#fff" />
      <path d={caminho.d} fill="#000" />
    </svg>
  )
}

export const soNesteComputador = (url: string) => {
  try {
    const h = new URL(url).hostname
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1' || h.endsWith('.localhost')
  } catch {
    return false
  }
}

export function ParearCelularSecao({ semTitulo = false }: { semTitulo?: boolean } = {}) {
  const { t } = useT()
  const [qr, setQr] = useState<{ url: string; ate: number } | null>(null)
  const [restante, setRestante] = useState(0)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const [semAlcance, setSemAlcance] = useState(false)
  const ws = useEstado((e) => e.ws)

  useIntervalo(
    () => {
      if (!qr) return
      const s = Math.round((qr.ate - Date.now()) / 1000)
      setRestante(s)
      if (s <= 0) setQr(null)
    },
    qr ? 1000 : null,
  )

  const pede = async () => {
    setErro('')
    setOcupado(true)
    try {
      const r = await api.emiteParearCelular()
      if (soNesteComputador(r.url)) {
        setSemAlcance(true)
        return
      }
      setQr({ url: r.url, ate: Date.now() + r.validadeS * 1000 })
      setRestante(r.validadeS)
    } catch (x) {
      setErro((x as Error).message || t('settings.pairPhone.error'))
    } finally {
      setOcupado(false)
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
            {t('settings.pairPhone.validFor', { tempo: contagem(restante) })}
          </p>
          <Botao pequeno tipo="fantasma" onClick={() => setQr(null)}>
            {t('settings.pairPhone.hide')}
          </Botao>
        </div>
      ) : (
        <Botao pequeno tipo="secundario" onClick={pede} disabled={ocupado}>
          {ocupado ? t('settings.pairPhone.generating') : t('settings.pairPhone.show')}
        </Botao>
      )}
      {semAlcance && (
        <div className="aviso-linha atencao" role="alert">
          {t('settings.pairPhone.unreachable')}{' '}
          {'brotoApp' in window && ws && (
            <button type="button" className="link-botao" onClick={() => vai(`/w/${ws}/ajustes/computador`)}>
              {t('settings.pairPhone.openReach')}
            </button>
          )}
        </div>
      )}
      {erro && (
        <p className="erro-texto" role="alert">
          {erro}
        </p>
      )}
    </section>
  )
}
