import type { time as en } from '../en/teamPackage'

export const time: Record<keyof typeof en, string> = {
  'teamExport.error.notTeam': 'O arquivo não é um time exportado.',
  'teamExport.error.newerVersion': 'Esse arquivo é de uma versão mais nova do broto.chat.',
  'teamExport.error.unsupportedVersion': 'Essa versão do arquivo ainda não é lida aqui.',
  'teamExport.error.noAgents': 'O arquivo não tem a lista de agentes.',
  'teamExport.todo.connectApps': 'conecte em Ajustes, Apps',
  'teamExport.todo.vault': 'guarde no Cofre',
  'teamExport.todo.model': 'escolha o cérebro do agente',
  'teamExport.todo.machines': 'configure em Máquinas',
  'teamExport.todo.file': 'traga o arquivo para a pasta do agente',
  'teamExport.todo.webhook': 'crie uma rotina por webhook',
  'teamExport.todo.configure': 'configure aqui',
  'teamExport.left.eventTrigger': 'dispara por um evento, que este app ainda não tem',
  'teamExport.left.mailTrigger': 'dispara por e-mail, que este app ainda não tem',
  'teamExport.left.otherTarget': 'posta num lugar que não veio no arquivo',
  'teamExport.left.schedule': 'agenda que este app ainda não repete',
  'teamExport.left.notInFile': 'não veio no arquivo',
  'teamExport.reason.exists': 'já existe aqui com esse nome',
  'teamExport.reason.agentMissing': 'o agente dela não vem',
  'teamExport.reason.channelMissing': 'o canal dela não vem',
  'teamExport.reason.invalidSkill': 'o arquivo da habilidade não tem nome ou instruções',
  'teamExport.reason.invalidSchedule': 'agenda inválida',
  'teamExport.reason.duplicate': 'aparece duas vezes no arquivo',
  'teamExport.reason.noAccess': 'só quem criou ou cuida do agente pode mudar isto',
  'teamExport.reason.needsSettings': 'só quem muda os ajustes do time pode atualizar este agente',
  'teamExport.reason.failed': 'deu erro ao criar',
  'teamExport.cc.mcpServers': 'servidores MCP do projeto: conecte em Ajustes › Apps',
  'teamExport.cc.settingsLabel': 'permissões e ganchos do Claude Code',
  'teamExport.cc.settings': 'aqui quem decide o que cada agente faz é o Acesso e a Autonomia de cada um',
  'teamExport.cc.tools':
    'ferramentas sem equivalente aqui; o terminal, os arquivos e a internet já vêm no Acesso de cada agente',
  'teamExport.cc.apps':
    'apps que os subagentes usam: conecte em Ajustes › Apps e libere no Acesso de cada agente',
  'teamExport.cc.models':
    'o modelo de cada um vem quando o cérebro da importação é Claude Code ou Anthropic; com outro, vale o escolhido',
}
