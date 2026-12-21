import { useRef } from 'react'
import { api } from '../cliente/api'
import { useEstado } from '../cliente/store'
import { useTelaVnc } from '../ganchos/telaRemota'
import { useT } from './i18n'

const DEMO = import.meta.env.VITE_ROTA === 'memoria'
const DEMO_ENDERECO = 'app.linear.app/broto/issues'

export function TelaAoVivo({
  maquinaId,
  agenteId,
  assumir,
  aoCair,
}: {
  maquinaId: string
  agenteId: string
  assumir: boolean
  aoCair?: (motivo: string) => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const caixa = useRef<HTMLDivElement>(null)
  const estado = useTelaVnc(caixa, {
    url: api.urlTelaAoVivo(ws, maquinaId, agenteId, assumir),
    assumir,
    ...(aoCair ? { aoCair } : {}),
  })

  return (
    <div className={`tela-ao-vivo ${assumir ? 'assumida' : ''}`}>
      {DEMO ? <TelaDemo /> : <div ref={caixa} className="tela-vnc" />}
      {estado !== 'ao-vivo' && (
        <div className="tela-aviso" role="status" aria-live="polite">
          {estado === 'ligando' ? (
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

function TelaDemo() {
  return (
    <div className="tela-demo" aria-hidden="true">
      <div className="tela-demo-janela">
        <div className="tela-demo-barra">
          <i />
          <i />
          <i />
          <span>{DEMO_ENDERECO}</span>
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
