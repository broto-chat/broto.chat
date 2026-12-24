import type { Agent, AiAccount } from '@broto/types'
import type { ReactNode } from 'react'
import { useT } from '../../../common/i18n'
import { Label } from '../../../primitives/base'
import { Icon } from '../../../primitives/Icon'
import { type ListProvider, providerSummary } from './providerCount'

export function ProvidersSummary({
  contas,
  agentes,
  claudeDetectado,
  chaves,
  filtro,
  muda,
  logo,
}: {
  contas: AiAccount[]
  agentes: Agent[]
  claudeDetectado: boolean
  chaves: ListProvider[]
  filtro: ListProvider | null
  muda: (p: ListProvider | null) => void
  logo: (p: ListProvider) => ReactNode
}) {
  const { t } = useT()
  const list = providerSummary(contas, agentes, { claudeDetectado, chaves })
  const connected = list.filter((p) => p.conectado || p.contas > 0)
  const other = list.filter((p) => !p.conectado && p.contas === 0)
  const line = (p: (typeof list)[number]) => (
    <li key={p.id}>
      <button
        type="button"
        className={`linha-app linha-provedor${filtro === p.id ? ' escolhida' : ''}`}
        aria-pressed={filtro === p.id}
        onClick={() => muda(filtro === p.id ? null : p.id)}
      >
        {logo(p.id)}
        <span className="item-textos">
          <span className="item-nome">
            {p.nome}{' '}
            {p.atencao === 'invalida' && (
              <Label papel="erro" icone="aviso">
                {t('settings.ai.summary.signinAgain')}
              </Label>
            )}
            {p.atencao === 'limite' && (
              <Label papel="atencao" icone="aviso">
                {t('settings.ai.summary.atLimit')}
              </Label>
            )}
          </span>
          <span className="item-sub">{p.texto}</span>
        </span>
        <Icon nome={filtro === p.id ? 'x' : 'direita'} tamanho={16} />
      </button>
    </li>
  )
  return (
    <section className="grupo-apps">
      <h3>{t('settings.ai.summary.title')}</h3>
      <p className="discreto pequeno">{t('settings.ai.summary.hint')}</p>
      {connected.length > 0 && (
        <>
          <p className="campo-rotulo">{t('settings.ai.summary.connected')}</p>
          <ul className="lista-apps">{connected.map(line)}</ul>
        </>
      )}
      {other.length > 0 && (
        <>
          <p className="campo-rotulo">{t('settings.ai.summary.others')}</p>
          <ul className="lista-apps">{other.map(line)}</ul>
        </>
      )}
    </section>
  )
}
