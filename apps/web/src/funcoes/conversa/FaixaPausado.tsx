import type { Agent } from '@broto/types'
import { api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { Icone } from '../../primitivas/Icone'

export function FaixaPausado({ agente }: { agente: Agent }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  return (
    <output className="faixa-pausado">
      <Icone nome="pausa" tamanho={15} />
      <span>{t('chat.paused.notice', { nome: agente.nome })}</span>
      <button
        type="button"
        className="botao botao-secundario botao-p"
        onClick={() => api.mudaAgente(ws, agente.id, { pausado: false }).catch(() => {})}
      >
        {t('chat.paused.resume')}
      </button>
    </output>
  )
}
