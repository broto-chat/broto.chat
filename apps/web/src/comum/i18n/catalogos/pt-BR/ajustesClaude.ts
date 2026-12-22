import type { ajustesClaude as en } from '../en/ajustesClaude'

export const ajustesClaude: Record<keyof typeof en, string> = {
  'settings.claude.title': 'Conectar ao Claude',
  'settings.claude.hint':
    'O Claude entra no broto.chat como você: conversa com os seus agentes, lê as conversas e decide aprovações e propostas. Ele só pode o que você pode.',
  'settings.claude.address.title': 'Endereço do conector',
  'settings.claude.address.hint': 'Um endereço só seu, com uma chave dentro. Trate como uma senha.',
  'settings.claude.address.generate': 'Gerar o endereço',
  'settings.claude.copied': 'Copiado',
  'settings.claude.copy': 'Copiar',
  'settings.claude.address.once': 'Aparece uma vez só. Se perder, gere outro.',
  'settings.claude.localOnly':
    'Este endereço ({publico}) só abre aqui. O claude.ai roda na nuvem e não chega nele.',
  'settings.claude.localFixApp':
    'Em Este computador › Servidor aqui, escolha "Pela internet (Tailscale Funnel)" e gere o endereço de novo.',
  'settings.claude.localFixWeb':
    'Ponha o broto.chat num endereço com https (Tailscale Funnel ou um domínio) e gere de novo.',
  'settings.claude.localCli': 'Pelo Claude Code neste mesmo computador, funciona como está.',
  'settings.claude.where.title': 'Onde colar',
  'settings.claude.where.app': 'claude.ai ou o app do Claude:',
  'settings.claude.where.appSteps':
    'Configurações › Conectores › Adicionar conector personalizado. Dê o nome broto.chat e cole o endereço.',
  'settings.claude.where.cli': 'Claude Code, no terminal:',
  'settings.claude.where.cliWait': 'o comando aparece depois de gerar o endereço.',
  'settings.claude.where.ask': 'Peça ao Claude algo como',
  'settings.claude.where.askExample': '"veja como está o meu time no broto.chat e teste a Seiva"',
  'settings.claude.revoke':
    'Para cortar o acesso, apague o token "Claude" em Sua conta › Tokens para o CLI e scripts. As conversas que ele mandar aparecem como suas.',
}
