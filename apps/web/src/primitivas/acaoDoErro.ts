import { traduz } from '@broto/tipos'

export function acaoDoErro(codigo?: string): { rotulo: string } | null {
  switch (codigo) {
    case 'conta_desconectada':
    case 'login_expirado':
      return { rotulo: traduz('ui.error.reconnect') }
    case 'sem_conta':
      return { rotulo: traduz('ui.error.connectAi') }
    case 'credito_esgotado':
    case 'limite_esgotado':
      return { rotulo: traduz('ui.error.seeAi') }
    default:
      return null
  }
}

export function textoDoErro(texto: string, codigo?: string): string {
  return acaoDoErro(codigo) ? texto : traduz('ui.error.couldntFinish', { text: texto })
}
