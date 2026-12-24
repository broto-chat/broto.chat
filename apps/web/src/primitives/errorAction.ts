import { translate } from '@broto/types'

export function errorAction(code?: string): { rotulo: string } | null {
  switch (code) {
    case 'conta_desconectada':
    case 'login_expirado':
      return { rotulo: translate('ui.error.reconnect') }
    case 'sem_conta':
      return { rotulo: translate('ui.error.connectAi') }
    case 'credito_esgotado':
    case 'limite_esgotado':
      return { rotulo: translate('ui.error.seeAi') }
    default:
      return null
  }
}

export function errorText(text: string, code?: string): string {
  return errorAction(code) ? text : translate('ui.error.couldntFinish', { text: text })
}
