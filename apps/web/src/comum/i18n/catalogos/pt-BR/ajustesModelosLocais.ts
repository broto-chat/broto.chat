import type { ajustesModelosLocais as en } from '../en/ajustesModelosLocais'

export const ajustesModelosLocais: Record<keyof typeof en, string> = {
  'settings.localModels.badge.good.label': 'Bom com ferramentas',
  'settings.localModels.badge.good.hint': 'Respondeu a uma chamada de ferramenta de teste.',
  'settings.localModels.badge.chat.label': 'Só conversa',
  'settings.localModels.badge.chat.hint': 'Conversa bem, mas não usou a ferramenta de teste.',
  'settings.localModels.badge.untested.label': 'Não testado',
  'settings.localModels.badge.untested.hint': 'Ainda não testamos este modelo.',
  'settings.localModels.testing': 'Testando…',
  'settings.localModels.announce': '{id}: {estado}.',
  'settings.localModels.testLabel': 'Testar {id}',
  'settings.localModels.test': 'Testar',
  'settings.localModels.testFailed': 'Não conseguimos testar. Tente de novo.',
  'settings.localModels.searching': 'Procurando Ollama e LM Studio…',
  'settings.localModels.error.title': 'Não deu para procurar agora.',
  'settings.localModels.error.hint': 'Tente de novo em instantes.',
  'settings.localModels.retry': 'Tentar de novo',
  'settings.localModels.none.title': 'Nenhum modelo local por aqui.',
  'settings.localModels.none.hint':
    'Abra o Ollama ou o LM Studio e carregue um modelo. Depois, procure de novo.',
  'settings.localModels.lookAgain': 'Procurar de novo',
  'settings.localModels.title': 'Modelos neste computador',
  'settings.localModels.hint': 'Só olhamos o que já roda aqui. Nada sai do seu computador.',
}
