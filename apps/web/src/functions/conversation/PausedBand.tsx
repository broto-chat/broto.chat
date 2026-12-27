import type { Agent } from '@broto/types'
import { api } from '../../client/api'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { Icon } from '../../primitives/Icon'

export function PausedBand({ agent }: { agent: Agent }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  return (
    <output className="faixa-pausado">
      <Icon name="pausa" size={15} />
      <span>{t('chat.paused.notice', { nome: agent.nome })}</span>
      <button
        type="button"
        className="botao botao-secundario botao-p"
        onClick={() => api.mudaAgente(ws, agent.id, { pausado: false }).catch(() => {})}
      >
        {t('chat.paused.resume')}
      </button>
    </output>
  )
}
