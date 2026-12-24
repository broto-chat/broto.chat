import type { Agent } from '@broto/types'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { Icone } from '../../primitivas/Icone'

export type ResumeStatus = 'idle' | 'sending' | 'failed'

export async function resumeAgent(request: () => Promise<unknown>, report: (status: ResumeStatus) => void) {
  report('sending')
  try {
    await request()
    report('idle')
  } catch {
    report('failed')
  }
}

export function PausedBannerView({
  name,
  status,
  onResume,
}: {
  name: string
  status: ResumeStatus
  onResume: () => void
}) {
  const { t } = useT()
  return (
    <output className="faixa-pausado">
      <Icone nome="pausa" tamanho={15} />
      <span>
        {t('chat.paused.notice', { nome: name })}
        {status === 'failed' && (
          <span className="erro-texto" role="alert">
            {t('chat.paused.resumeFailed')}
          </span>
        )}
      </span>
      <button
        type="button"
        className="botao botao-secundario botao-p"
        disabled={status === 'sending'}
        onClick={onResume}
      >
        {t('chat.paused.resume')}
      </button>
    </output>
  )
}

export function FaixaPausado({ agente }: { agente: Agent }) {
  const ws = useEstado((e) => e.ws) as string
  const [status, setStatus] = useState<ResumeStatus>('idle')
  return (
    <PausedBannerView
      name={agente.nome}
      status={status}
      onResume={() => resumeAgent(() => api.mudaAgente(ws, agente.id, { pausado: false }), setStatus)}
    />
  )
}
