import type { LivreNoDisco } from '@broto/tipos/versoes'
import { useState } from 'react'
import { pede } from '../cliente/api'
import { vai } from '../cliente/rota'
import { idiomaAtual, useT } from '../comum/i18n'
import { useCarrega } from '../ganchos/carga'
import { usePreferencia } from '../ganchos/preferencia'
import { useIntervalo } from '../ganchos/tempo'
import { Icone } from '../primitivas/Icone'

const CINCO_MINUTOS = 5 * 60_000

export const emGb = (b: number) =>
  `${(b / 1024 ** 3).toLocaleString(idiomaAtual(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} GB`

export function CartaoDoDisco({ ws }: { ws: string }) {
  const { t } = useT()
  const [disco, setDisco] = useState<LivreNoDisco | null>(null)
  const [semAcesso, setSemAcesso] = useState(false)
  const [dispensado, setDispensado] = usePreferencia('disco-quase-cheio-dispensado', false)
  const le = () =>
    pede<LivreNoDisco | null>('GET', '/servidor/disco/livre')
      .then((d) => {
        setDisco(d)
        if (d?.nivel === 'ok' && dispensado) setDispensado(false)
      })
      .catch(() => setSemAcesso(true))
  useCarrega(le, [])
  useIntervalo(le, semAcesso ? null : CINCO_MINUTOS)
  if (!disco || disco.nivel !== 'quase' || dispensado) return null
  const usado = disco.total - disco.livre
  const pct = Math.min(100, Math.floor((usado / disco.total) * 100))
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
          strokeDasharray={`${pct} 100`}
        />
        <text x="18" y="21.5" textAnchor="middle">
          {pct}%
        </text>
      </svg>
      <div className="cartao-disco-textos">
        <strong>{t('shell.disk.almostFull')}</strong>
        <span>{t('shell.disk.free', { free: emGb(disco.livre), total: emGb(disco.total) })}</span>
        <button
          type="button"
          className="botao botao-secundario botao-p"
          onClick={() => vai(`/w/${ws}/ajustes/servidor`)}
        >
          {t('shell.disk.seeWhat')}
        </button>
      </div>
      <button
        type="button"
        className="cartao-disco-fecha"
        aria-label={t('shell.disk.hide')}
        title={t('shell.disk.hide')}
        onClick={() => setDispensado(true)}
      >
        <Icone nome="x" tamanho={13} />
      </button>
    </section>
  )
}
