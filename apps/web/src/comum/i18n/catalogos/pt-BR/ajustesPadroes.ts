import type { ajustesPadroes as en } from '../en/ajustesPadroes'

export const ajustesPadroes: Record<keyof typeof en, string> = {
  'settings.agentDefaults.title': 'Padrões dos agentes',
  'settings.agentDefaults.hint':
    'O que vale para todos os agentes deste workspace. Cada agente pode mudar o seu no perfil.',
  'settings.agentDefaults.noPermission': 'Só quem cuida dos ajustes do time muda estas opções.',
  'settings.agentDefaults.rightHand.title': 'Braço direito',
  'settings.agentDefaults.rightHand.hint':
    'O agente que responde no Início e no notch, organiza o time e escreve as notas das reuniões.',
  'settings.agentDefaults.rightHand.none': 'Nenhum',
  'settings.agentDefaults.rightHand.noAgent': 'Nenhum agente',
  'settings.agentDefaults.rightHand.changed': '{nome} é o braço direito agora',
  'settings.agentDefaults.autonomy.title': 'Autonomia',
  'settings.agentDefaults.autonomy.hint': 'Quanto os agentes fazem sozinhos e o que pede o seu ok.',
  'settings.agentDefaults.autonomy.rules.one': '{modo} · {n} regras',
  'settings.agentDefaults.autonomy.rules.other': '{modo} · {n} regras',
  'settings.agentDefaults.language.title': 'Como os agentes falam com você',
  'settings.agentDefaults.language.hint':
    'Simples evita termos técnicos; técnico mostra comandos e caminhos.',
  'settings.agentDefaults.language.label': 'Linguagem',
  'settings.agentDefaults.language.simple': 'Simples',
  'settings.agentDefaults.language.technical': 'Técnico',
  'settings.agentDefaults.language.simpleDone': 'Os agentes falam sem termos técnicos',
  'settings.agentDefaults.language.technicalDone': 'Os agentes mostram comandos e caminhos',
  'settings.agentDefaults.howIDid.title': 'Mostrar “Como fiz” aberto',
  'settings.agentDefaults.howIDid.hint': 'Por padrão, os passos do agente ficam recolhidos.',
  'settings.agentDefaults.howIDid.label': 'Como fiz aberto',
  'settings.agentDefaults.howIDid.on': '“Como fiz” abre sozinho',
  'settings.agentDefaults.howIDid.off': '“Como fiz” fica recolhido',
}
