import { translate } from '@broto/tipos'

export function acaoDoErro(codigo?: string): { rotulo: string } | null {
  switch (codigo) {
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

export function textoDoErro(texto: string, codigo?: string): string {
  return acaoDoErro(codigo) ? texto : translate('ui.error.couldntFinish', { text: texto })
}
