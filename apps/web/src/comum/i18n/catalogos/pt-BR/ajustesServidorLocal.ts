import type { ajustesServidorLocal as en } from '../en/ajustesServidorLocal'

export const ajustesServidorLocal: Record<keyof typeof en, string> = {
  'settings.localServer.anAgent': 'Um agente',
  'settings.localServer.activity.empty':
    'Nada ainda. O que o app e os agentes fizerem aqui aparece nesta lista.',
  'settings.localServer.downloading': 'Baixando…',
  'settings.localServer.retryFailed': 'Não deu para tentar de novo.',
  'settings.localServer.searching': 'Procurando…',
  'settings.localServer.searchFailed': 'Não deu para procurar: {erro}',
  'settings.localServer.versionReady': 'A versão {versao} está pronta.',
  'settings.localServer.upToDate': 'Você já está na versão mais nova.',
  'settings.localServer.failed': 'não deu',
  'settings.localServer.version': 'Versão',
  'settings.localServer.updates.title': 'Atualizações',
  'settings.localServer.updates.checked': 'Procurou {quando}.',
  'settings.localServer.updates.never': 'Ainda não procurou.',
  'settings.localServer.channel.title': 'Canal de atualização',
  'settings.localServer.channel.beta':
    'Você recebe as versões beta antes de todo mundo. Elas podem ter erros.',
  'settings.localServer.channel.stable': 'Só as versões estáveis. É o mais seguro.',
  'settings.localServer.channel.optStable': 'Estável',
  'settings.localServer.channel.optBeta': 'Beta',
  'settings.localServer.updates.now': 'Atualizar agora',
  'settings.localServer.updates.check': 'Procurar atualização',
  'settings.localServer.auto.title': 'Atualizar sozinho de madrugada',
  'settings.localServer.auto.hint': 'Só quando nenhum agente está trabalhando.',
  'settings.localServer.auto.label': 'Atualizar sozinho',
  'settings.localServer.undone.title': 'A versão {de} não abriu direito',
  'settings.localServer.undone.hint': 'Ela foi desfeita sozinha e você está na {para}. Nada seu se perdeu.',
  'settings.localServer.undone.retry': 'Tentar de novo',
  'settings.localServer.where.title': 'Onde o broto.chat roda',
  'settings.localServer.where.local': 'Neste computador',
  'settings.localServer.where.cloud': 'Na nuvem do broto.chat',
  'settings.localServer.where.server': 'Num servidor',
  'settings.localServer.where.localHint':
    'Trocar não apaga nada: os dados ficam aqui para quando você voltar.',
  'settings.localServer.where.switch': 'Trocar',
}
