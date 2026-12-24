import { useRef } from 'react'
import { api } from '../cliente/api'
import { useEstado } from '../cliente/store'
import { useVncScreen } from '../ganchos/remoteScreen'
import { useT } from './i18n'

const DEMO = import.meta.env.VITE_ROTA === 'memoria'
const DEMO_ADDRESS = 'app.linear.app/broto/issues'

export function LiveScreen({
  maquinaId,
  agenteId,
  assumir,
  aoCair,
}: {
  maquinaId: string
  agenteId: string
  assumir: boolean
  aoCair?: (reason: string) => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const inbox = useRef<HTMLDivElement>(null)
  const state = useVncScreen(inbox, {
    url: api.urlTelaAoVivo(ws, maquinaId, agenteId, assumir),
    assumir,
    ...(aoCair ? { aoCair } : {}),
  })

  return (
    <div className={`tela-ao-vivo ${assumir ? 'assumida' : ''}`}>
      {DEMO ? <DemoScreen /> : <div ref={inbox} className="tela-vnc" />}
      {state !== 'ao-vivo' && (
        <div className="tela-aviso" role="status" aria-live="polite">
          {state === 'ligando' ? (
            <>
              <span className="girando" aria-hidden="true" /> {t('common.liveScreen.starting')}
            </>
          ) : (
            t('common.liveScreen.unavailable')
          )}
        </div>
      )}
    </div>
  )
}

function DemoScreen() {
  return (
    <div className="tela-demo" aria-hidden="true">
      <div className="tela-demo-janela">
        <div className="tela-demo-barra">
          <i />
          <i />
          <i />
          <span>{DEMO_ADDRESS}</span>
        </div>
        <div className="tela-demo-corpo">
          <div className="tela-demo-lado">
            <b />
            <b />
            <b />
            <b />
          </div>
          <div className="tela-demo-lista">
            {[
              '#58 Arrastar e soltar no quadro',
              '#57 Composer no iPhone',
              '#55 Convites por e-mail',
              '#52 Tema claro',
            ].map((t) => (
              <p key={t}>{t}</p>
            ))}
          </div>
        </div>
      </div>
      <span className="tela-demo-cursor" />
    </div>
  )
}
