import type { Part } from '@broto/types'
import { go } from '../client/route'
import { useAppState } from '../client/store'
import { useAskAgain } from '../hooks/askAgain'
import { Button } from '../primitives/base'
import { Icon } from '../primitives/Icon'
import { accountProblem } from './accountProblem'
import { useT } from './i18n'

export function AccountError({
  part,
  compacto,
}: {
  part: Extract<Part, { tipo: 'error' }>
  compacto?: boolean
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agent = useAppState((e) => e.painel?.agentes.find((a) => a.id === part.agentId)?.nome)
  const accounts = useAppState((e) => !!e.painel?.permissoes.includes('chaves.ia'))
  const apps = useAppState((e) => !!e.painel?.permissoes.includes('apps.conectar'))
  const canAsk = useAppState((e) => !!part.runId && e.conta?.pessoa?.id === part.askerId)
  const { sending, error, askAgain } = useAskAgain(part.runId)
  const { title, support, button } = accountProblem(part, { agent, accounts, apps })
  return (
    <div
      className={`${compacto ? 'bolha-erro' : 'cartao-erro'} erro-conta ${part.waiting ? 'esperando' : ''}`}
      role="status"
    >
      <Icon nome="aviso" tamanho={compacto ? 14 : 16} />
      <span className="erro-conta-texto">
        <strong>{title}</strong>
        {support && <span className="erro-conta-apoio">{support}</span>}
        {part.asked && <span className="erro-conta-apoio">{t('chat.stopped.asked')}</span>}
        {error && !part.asked && <span className="erro-conta-apoio">{t('chat.empty.failed')}</span>}
      </span>
      {button && (
        <Button pequeno onClick={() => go(`/w/${ws}/settings/${button.page}`)}>
          {button.label}
        </Button>
      )}
      {canAsk && !part.asked && (
        <Button pequeno disabled={sending} onClick={askAgain}>
          {sending ? t('chat.empty.sending') : t('ui.error.tryAgain')}
        </Button>
      )}
    </div>
  )
}
