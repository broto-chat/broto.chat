import { useState } from 'react'
import { type EstadoDisco, EVENTO_DISCO_CHEIO } from '../cliente/api'
import { idiomaAtual, useT } from '../comum/i18n'
import { useAvisos } from '../ganchos/avisos'
import { useCarrega } from '../ganchos/carga'
import { useEvento } from '../ganchos/evento'
import { useIntervalo } from '../ganchos/tempo'

const emGb = (b: number) =>
  `${(b / 1024 ** 3).toLocaleString(idiomaAtual(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} GB`

async function confere(): Promise<boolean | null> {
  try {
    const r = await fetch('/api/health', { cache: 'no-store' })
    const d = (await r.json()) as { disco?: { travado?: boolean } }
    return Boolean(d.disco?.travado)
  } catch {
    return null
  }
}

export function DiscoCheio() {
  const [disco, setDisco] = useState<EstadoDisco | null>(null)

  useCarrega(
    () =>
      confere().then((t) => {
        if (t) setDisco((d) => d ?? { travado: true, livre: null })
      }),
    [],
  )
  useEvento('janela', EVENTO_DISCO_CHEIO, (ev) => setDisco((ev as CustomEvent<EstadoDisco>).detail))
  useAvisos((a) => {
    if (a.tipo === 'disco') setDisco(a.travado ? a : null)
  })

  useIntervalo(
    () =>
      confere().then((x) => {
        if (x === false) setDisco(null)
      }),
    disco?.travado ? 20_000 : null,
  )

  if (!disco?.travado) return null
  return (
    <CartaoDiscoCheio
      disco={disco}
      conferir={() =>
        confere().then((x) => {
          if (x === false) setDisco(null)
        })
      }
    />
  )
}

export function CartaoDiscoCheio({ disco, conferir }: { disco: EstadoDisco; conferir: () => void }) {
  const { t } = useT()
  return (
    <div className="disco-cheio" role="alertdialog" aria-modal="true" aria-labelledby="disco-cheio-titulo">
      <div className="disco-cheio-cartao">
        <h2 id="disco-cheio-titulo">{t('shell.disk.full.title')}</h2>
        <p>
          {disco.livre !== null ? `${t('shell.disk.full.left', { free: emGb(disco.livre) })} ` : ''}
          {t('shell.disk.full.text')}
        </p>
        <p>{t('shell.disk.full.free', { free: emGb(disco.destravaCom ?? 3 * 1024 ** 3) })}</p>
        <button type="button" className="botao botao-secundario" onClick={conferir}>
          {t('shell.disk.full.check')}
        </button>
      </div>
    </div>
  )
}
