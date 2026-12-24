import type { settingsCodex as en } from '../en/settingsCodex'

export const settingsCodex: Record<keyof typeof en, string> = {
  'settings.codex.signInAgain': 'Entrar de novo em {apelido}',
  'settings.codex.title': 'Conta Codex',
  'settings.codex.hint':
    'O Codex é o agente de código da OpenAI. Os agentes usam o seu plano do ChatGPT ou uma chave.',
  'settings.codex.back': 'Voltar',
  'settings.codex.cancel': 'Cancelar',
  'settings.codex.checking': 'Conferindo…',
  'settings.codex.connect': 'Conectar',
  'settings.codex.how': 'Como entrar',
  'settings.codex.mode.chatgpt': 'Plano do ChatGPT',
  'settings.codex.mode.key': 'Chave da OpenAI',
  'settings.codex.name': 'Nome',
  'settings.codex.name.hint': 'Como a conta aparece na lista. Opcional.',
  'settings.codex.name.placeholder': 'Codex do time',
  'settings.codex.key.hint': 'Paga por uso. Fica cifrada neste servidor.',
  'settings.codex.key.placeholder': 'sk-…',
  'settings.codex.step1': 'Peça um código e entre com a sua conta do ChatGPT na página da OpenAI.',
  'settings.codex.getAnother': 'Pegar outro código',
  'settings.codex.getCode': 'Pegar o código',
  'settings.codex.step2': 'Digite este código na página. Ele vale por 15 minutos.',
  'settings.codex.copied': 'Copiado',
  'settings.codex.copy': 'Copiar',
  'settings.codex.openPage': 'Abrir a página',
  'settings.codex.signedIn': 'Entrou. Agora é só conectar.',
  'settings.codex.waiting': 'Esperando você entrar na página…',
  'settings.codex.privacy':
    'O login fica com o Codex, numa pasta só desta conta neste servidor. O broto não guarda nem vê o token.',
  'settings.codex.failed': 'A entrada não deu certo. Comece de novo.',
}
