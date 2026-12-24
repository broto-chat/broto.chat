import type { ajustesHistorico as en } from '../en/ajustesHistorico'

export const ajustesHistorico: Record<keyof typeof en, string> = {
  'settings.history.title': 'Histórico',
  'settings.history.hint':
    'Toda mudança feita por uma pessoa ou pelo braço direito. Desfazer volta o valor de antes. O que foi apagado do cofre, dos apps ou das máquinas não volta.',
  'settings.history.filter': 'Filtrar',
  'settings.history.filter.all': 'Tudo',
  'settings.history.filter.workspace': 'Ajustes do workspace',
  'settings.history.filter.sector': 'Setor {nome}',
  'settings.history.filter.role': 'Cargo {nome}',
  'settings.history.loading': 'Carregando…',
  'settings.history.empty.title': 'Nada mudou ainda',
  'settings.history.empty.hint': 'Quando alguém mudar um agente ou um ajuste, aparece aqui.',
  'settings.history.someone': 'Alguém',
  'settings.history.undone': 'desfeita',
  'settings.history.onBehalf': ' · a pedido de {nome}',
  'settings.history.byProposal': ' · por proposta',
  'settings.history.undo': 'Desfazer',
  'settings.history.tab.changes': 'Mudanças',
  'settings.history.today': 'Hoje',
  'settings.history.yesterday': 'Ontem',
}
