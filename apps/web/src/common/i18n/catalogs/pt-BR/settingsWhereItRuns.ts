import type { settingsWhereItRuns as en } from '../en/settingsWhereItRuns'

export const settingsWhereItRuns: Record<keyof typeof en, string> = {
  'settings.where.reach.local': 'só neste computador',
  'settings.where.reach.tailscale': 'pela rede do Tailscale',
  'settings.where.reach.funnel': 'pela internet, pelo Tailscale',
  'settings.where.reach.address': 'por um endereço seu',
  'settings.where.title': 'Onde o broto roda',
  'settings.where.hint': 'O servidor, este computador, as máquinas dos agentes e o seu celular.',
  'settings.where.server.title': 'Servidor',
  'settings.where.server.docker': 'broto.chat {versao}, no Docker. Você cuida dele.',
  'settings.where.server.vps': 'broto.chat {versao}, numa VPS. Você cuida dele.',
  'settings.where.server.local': 'Roda neste computador, dentro do app. Os dados ficam aqui.',
  'settings.where.server.remote':
    'Você entra por {host}. Quem é dono do servidor cuida das atualizações e das cópias.',
  'settings.where.server.detail': 'Atualizações e cópias',
  'settings.where.computer.title': 'Este computador',
  'settings.where.computer.local': 'O servidor roda aqui e é visto {alcance}. {copia}',
  'settings.where.computer.lastBackup': 'Última cópia {quando}.',
  'settings.where.computer.noBackup': 'Nenhuma cópia ainda.',
  'settings.where.computer.remote':
    'Conectado a um servidor de fora. Aqui ficam as permissões e as pastas que os agentes usam.',
  'settings.where.computer.detail': 'Detalhes',
  'settings.where.machines.title': 'Máquinas dos agentes',
  'settings.where.machines.none': 'Nenhuma ainda. Uma máquina dá tela, navegador e terminal para os agentes.',
  'settings.where.machines.on.one': '{ligadas} de {n} ligada{problemas}.',
  'settings.where.machines.on.other': '{ligadas} de {n} ligadas{problemas}.',
  'settings.where.machines.problems': ', {n} com problema',
  'settings.where.machines.see': 'Ver as máquinas',
  'settings.where.machines.add': 'Adicionar',
  'settings.where.machines.error': 'com erro',
  'settings.where.phone.title': 'Celular',
  'settings.where.phone.hint': 'Entre no broto pelo celular, sem digitar senha.',
  'settings.where.install.title': 'Levar o broto para um servidor',
  'settings.where.install.hint':
    'Para o time entrar de qualquer lugar, com o broto ligado o tempo todo: o comando para uma VPS.',
}
