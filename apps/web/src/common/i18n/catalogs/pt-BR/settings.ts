import type { settings as en } from '../en/settings'

export const settings: Record<keyof typeof en, string> = {
  'settings.appearance.title': 'Preferências',
  'settings.theme.title': 'Tema',
  'settings.theme.hint': 'Escuro é o padrão. Vale só para você, neste navegador.',
  'settings.theme.system': 'Sistema',
  'settings.theme.dark': 'Escuro',
  'settings.theme.light': 'Claro',
  'settings.language.title': 'Idioma',
  'settings.language.hint': 'A língua das telas e dos agentes de que você cuida.',
  'settings.appearance.intro': 'Só para você. O time não vê nem muda.',
  'settings.appearance.section': 'Aparência',
  'settings.appearance.conversation': 'Conversa',
  'settings.appearance.shortcuts': 'Atalhos',
  'settings.appearance.keyboard': 'Atalhos de teclado',
  'settings.background.title': 'Fundo da conversa',
  'settings.background.hint': 'Vale para todas as conversas. Fica neste navegador.',
}
