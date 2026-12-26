export const audit: Record<string, Record<string, string>> = {
  'conexao.': {
    'Turned on the GitHub tools through the broto app': 'Ligou as ferramentas do GitHub pelo app do broto',
    'Added the connection {name}': 'Adicionou a conexão {name}',
    'Removed the connection {name}': 'Removeu a conexão {name}',
    'Connected {name}': 'Conectou {name}',
  },
  'servidor.': {
    'Disk almost full ({free} free): agents stopped until space is freed':
      'Disco quase cheio ({free} livres): os agentes pararam até liberar espaço',
    'Space is back ({free} free): agents resume from where they stopped':
      'Voltou a ter espaço ({free} livres): os agentes retomam de onde pararam',
  },
  'maquina.': {
    'Turned on the machine Este servidor for the agents': 'Ligou a máquina Este servidor para os agentes',
    '{name} disconnected': '{name} desconectou',
    '{name} connected ({host}, version {version})': '{name} conectou ({host}, versão {version})',
    'Created the machine {name}': 'Criou a máquina {name}',
    'Restarted {name}': 'Reiniciou {name}',
  },
  'conta_ia.': {
    'The AI account {name} became without access': 'A conta de IA {name} ficou sem acesso',
    'The AI account {name} became at the limit': 'A conta de IA {name} chegou ao limite',
    'The AI account {name} stopped: its address is no longer accepted':
      'A conta de IA {name} parou: o endereço dela não é mais aceito',
    'Signed in again to the Codex account {name}': 'Entrou de novo na conta Codex {name}',
    'Connected the Codex account {name}': 'Conectou a conta Codex {name}',
    'Signed in again to the Claude account {name}': 'Entrou de novo na conta Claude {name}',
    'Connected the Claude account {name}': 'Conectou a conta Claude {name}',
    'Added the AI account {name}': 'Adicionou a conta de IA {name}',
    'Changed the AI account {name}': 'Mudou a conta de IA {name}',
    'Replaced the credential of the AI account {name}': 'Trocou a credencial da conta de IA {name}',
    'Removed the AI account {name}': 'Removeu a conta de IA {name}',
    'Brought back the AI account {name}': 'Restaurou a conta de IA {name}',
    'Changed the order in which AI accounts are used': 'Mudou a ordem de uso das contas de IA',
  },
  'codex.': {
    'Installed Codex on this server': 'Instalou o Codex neste servidor',
  },
  'tela.': {
    "Took over an agent's screen": 'Assumiu a tela de um agente',
    "Gave an agent's screen back": 'Devolveu a tela de um agente',
  },
  'time.': {
    'Imported a team: {created} created, {updated} updated':
      'Importou um time: {created} criados, {updated} atualizados',
    'Exported the team': 'Exportou o time',
  },
  'pessoa.': {
    '{name} joined the workspace': '{name} entrou no workspace',
    '{name} deleted their own account': '{name} apagou a própria conta',
    'Changed what {name} sees': 'Mudou o que {name} vê',
    'Changed the roles of {name}': 'Mudou os cargos de {name}',
    'Changed {name} to {role}': 'Mudou {name} para {role}',
    '{name} left the team': '{name} saiu do time',
    'Removed {name} from the team': 'Tirou {name} do time',
    '{name} joined through {via}': '{name} entrou por {via}',
    '{name} turned on SSO on the account': '{name} ligou o SSO na conta',
    'Invited {email}': 'Convidou {email}',
    'SCIM: {name} deactivated by the provider': 'SCIM: {name} foi desativado pelo provedor',
    'SCIM: {name} joined through the provider': 'SCIM: {name} entrou pelo provedor',
  },
  'workspace.': {
    'Created the workspace {name}': 'Criou o workspace {name}',
  },
  membros: {
    'Changed the usage limits per person': 'Mudou os limites de uso por pessoa',
    'Changed what the whole team can do': 'Mudou o que o time todo pode fazer',
  },
  'conta.': {
    '{name} signed in on this computer, without a password': '{name} entrou neste computador, sem senha',
    '{name} paired a phone by QR': '{name} pareou um celular por QR',
  },
  rotina: {
    'Webhook triggered {name}': 'Um webhook disparou {name}',
    'Marked the source of the routine {name} as their own system':
      'Marcou a origem da rotina {name} como um sistema próprio',
    'Removed the own system mark from the routine {name}':
      'Tirou a marca de sistema próprio da rotina {name}',
  },
  'cartao.': {
    'Used the {action} button on a card': 'Usou o botão {action} em um cartão',
    'Card refused: {reason}': 'Cartão recusado: {reason}',
    'Showed a card ({kind})': 'Mostrou um cartão ({kind})',
  },
  'conversa.': {
    'Reduced {item} of {name} in this conversation': 'Reduziu {item} de {name} nesta conversa',
    'Undid the reduction of {name} in this conversation': 'Desfez a redução de {name} nesta conversa',
    'Changed how agents reply in #{channel}': 'Mudou como os agentes respondem em #{channel}',
    'Archived the channel #{channel}': 'Arquivou o canal #{channel}',
    'Unarchived the channel #{channel}': 'Desarquivou o canal #{channel}',
    'Changed the permissions of #{channel}': 'Mudou as permissões de #{channel}',
    'Deleted the channel #{channel}': 'Apagou o canal #{channel}',
    'Exported a thread of {name} as Markdown': 'Exportou uma thread de {name} em Markdown',
    'Exported {name} as Markdown': 'Exportou {name} em Markdown',
    'Wrote from the notch': 'Escreveu pelo notch',
  },
  pagina: {
    'Accepted the suggestion on "{title}"': 'Aceitou a sugestão em "{title}"',
    'Dismissed the suggestion on "{title}"': 'Dispensou a sugestão em "{title}"',
    'Suggested "{title}" in the brain': 'Sugeriu "{title}" no cérebro',
    'Updated "{title}" in the brain': 'Atualizou "{title}" no cérebro',
    'Recorded "{title}" in the brain': 'Registrou "{title}" no cérebro',
  },
  'cerebro.': {
    'Imported {total} notes into the brain': 'Importou {total} notas para o cérebro',
  },
  'wiki.': {
    'Created the page {title} in the wiki': 'Criou a página {title} na wiki',
    'Deleted the page {title} from the wiki': 'Apagou a página {title} da wiki',
  },
  'integracao.': {
    'Connected the app {name}': 'Conectou o app {name}',
    'Disconnected the app {name}': 'Desconectou o app {name}',
    '{name} wrote in #{channel}': '{name} escreveu em #{channel}',
  },
  'habilidade.': {
    'Saved a run as the proposed skill /{name}': 'Salvou uma execução como a habilidade proposta /{name}',
    'Skill imported from {source}': 'Habilidade importada de {source}',
    '{total} skills imported from {source}': '{total} habilidades importadas de {source}',
    'Turned on the skill /{name} (version {version})': 'Ligou a habilidade /{name} (versão {version})',
  },
  'memoria.': {
    'Deleted a memory of {name}': 'Apagou uma memória de {name}',
  },
  'resumo.': {
    'Dismissed the catch-up summary': 'Dispensou o resumo de retorno',
  },
  'cofre.': {
    'Saved {name} in the vault': 'Salvou {name} no cofre',
    "Saved {name} in the vault at an agent's request": 'Salvou {name} no cofre a pedido de um agente',
    'Changed the value of {name}': 'Mudou o valor de {name}',
    'Changed {fields} of {name}': 'Mudou {fields} de {name}',
    'Removed {name} from the vault': 'Removeu {name} do cofre',
    'Used {name}': 'Usou {name}',
  },
  'scim.': {
    'Generated a new SCIM token (the previous one stopped working)':
      'Gerou um novo token SCIM (o anterior parou de funcionar)',
    'Revoked the SCIM token': 'Revogou o token SCIM',
  },
  'zeladoria.': {
    'The housekeeping cleaned {list}': 'A zeladoria limpou {list}',
    '{count} work copy(ies)': '{count} cópia(s) de trabalho',
    '{count} branch(es) already on the remote': '{count} ramo(s) que já estavam no remoto',
    '{count} unused clone(s) ({size})': '{count} clone(s) parado(s) ({size})',
    '{name} joined the team to look after the organization':
      '{name} entrou no time para cuidar da organização',
    '{name} decided to leave it for later: {reason}': '{name} decidiu deixar para depois: {reason}',
    '{name} decided continue: {reason}': '{name} decidiu continuar: {reason}',
    '{name} decided discontinue: {reason}': '{name} decidiu descontinuar: {reason}',
    'Turned on the housekeeping': 'Ligou a zeladoria',
    'Turned off the housekeeping': 'Desligou a zeladoria',
    'The housekeeping deleted the folder of {names}, as decided':
      'A zeladoria apagou a pasta de {names}, como decidido',
    'The housekeeping cleaned {names}': 'A zeladoria limpou {names}',
    '{name} sent the weekly summary': '{name} mandou o resumo da semana',
  },
  'voz.': {
    'Set the voice back to automatic': 'Voltou a voz para automático',
    'Chose the voice engine: {engine}': 'Escolheu o motor de voz: {engine}',
  },
  'segredo.': {
    'Saved {name}': 'Salvou {name}',
    'Deleted {name}': 'Apagou {name}',
  },
  'setor.': {
    'Created the department {name}': 'Criou o setor {name}',
    'Changed {fields} of the department {name}': 'Mudou {fields} do setor {name}',
    'Deleted the department {name}': 'Apagou o setor {name}',
    'SCIM: group {name}': 'SCIM: grupo {name}',
  },
  'cargo.': {
    'Created the role {name}': 'Criou o cargo {name}',
    'Changed the role {name}': 'Mudou o cargo {name}',
    'Deleted the role {name}': 'Apagou o cargo {name}',
  },
  'agente.': {
    'Changed {total} agents in bulk': 'Mudou {total} agentes de uma vez',
    'Changed {name} in bulk': 'Mudou {name} em lote',
    'Created the agent {name}': 'Criou o agente {name}',
    'Changed {fields} of {name}': 'Mudou {fields} de {name}',
    'Duplicated {name} as {copy}': 'Duplicou {name} como {copy}',
    'Archived {name}': 'Arquivou {name}',
    'Moved {name} from #{from} to #{channel}': 'Levou {name} de #{from} para #{channel}',
    'Added {name} to #{channel}': 'Colocou {name} em #{channel}',
    'Removed {name} from #{channel}': 'Tirou {name} de #{channel}',
  },
  'vigia.': {
    'A callback link was called': 'Um link de retorno foi chamado',
  },
  'agenda.': {
    'Connected Google Calendar to Meetings': 'Conectou o Google Agenda às Reuniões',
  },
  'telegram.': {
    'Connected the Telegram bot @{user}': 'Conectou o bot do Telegram @{user}',
    'Removed the Telegram bot': 'Removeu o bot do Telegram',
  },
  'sso.': {
    'The TXT record of {domain} is gone: the domain no longer counts for SSO':
      'O registro TXT de {domain} sumiu: o domínio não vale mais para o SSO',
    'Proved the domain {domain} for SSO': 'Comprovou o domínio {domain} para o SSO',
    'Changed the company login provider: existing accounts must connect again':
      'Trocou o provedor do login da empresa: contas que já existiam precisam conectar de novo',
    'The server owner reset the password of {name}': 'O dono do servidor redefiniu a senha de {name}',
    'Saved the SSO secret': 'Salvou o segredo do SSO',
    'Deleted the SSO secret': 'Apagou o segredo do SSO',
  },
  'github.': {
    'Issued a GitHub installation token': 'Emitiu um token de instalação do GitHub',
    'Started connecting GitHub (manifest built)': 'Começou a conectar o GitHub (manifesto criado)',
    'Refused a GitHub return with an invalid state': 'Recusou um retorno do GitHub com estado inválido',
    'GitHub refused the manifest code': 'O GitHub recusou o código do manifesto',
    'Created the app {name} on GitHub': 'Criou o app {name} no GitHub',
    'Refused an installation that does not belong to the app': 'Recusou uma instalação que não é do app',
    'Installed the app on an account': 'Instalou o app em uma conta',
    'Installed the app on {name}': 'Instalou o app em {name}',
    'Disconnected GitHub and deleted the credentials': 'Desconectou o GitHub e apagou as credenciais',
    'Refused a GitHub delivery without a valid signature':
      'Recusou uma entrega do GitHub sem assinatura válida',
    'The app was uninstalled on GitHub': 'O app foi desinstalado no GitHub',
  },
  'aprovacao.': {
    'Released the rest of the work of {name}': 'Liberou o resto do trabalho de {name}',
  },
  'auditoria.': {
    'Exported {total} audit events (download)': 'Exportou {total} registros de auditoria (arquivo)',
    'Exported {total} audit events (webhook)': 'Exportou {total} registros de auditoria (webhook)',
  },
  'gravacao.': {
    'Recorded a task ({steps} steps, {sensitive} sensitive)':
      'Gravou uma tarefa ({steps} passos, {sensitive} sensíveis)',
    'Approved the recording as the proposed skill /{name}':
      'Aprovou a gravação como a habilidade proposta /{name}',
    'Dismissed a recording': 'Descartou uma gravação',
  },
  'gestao.': {
    'Declined the proposal: {title}': 'Recusou a proposta: {title}',
    'Undid: {summary}': 'Desfez: {summary}',
    '{name} proposed: {title} (1 change)': '{name} propôs: {title} (1 mudança)',
    '{name} proposed: {title} ({count} changes)': '{name} propôs: {title} ({count} mudanças)',
  },
  'verificador.': {
    '{name} will verify PR {number} of {repository}': '{name} vai verificar o PR {number} de {repository}',
  },
  'contrato.': {
    '{name} checked the contract of {repository}: passed':
      '{name} conferiu o contrato de {repository}: passou',
    '{name} checked the contract of {repository}: did not pass':
      '{name} conferiu o contrato de {repository}: não passou',
    '{name} was told {repository} has no project contract':
      '{name} foi avisado de que {repository} não tem contrato de projeto',
    '{name} proposed the project contract of {repository}':
      '{name} propôs o contrato de projeto de {repository}',
    '{name} verified PR {number} of {repository}: approved':
      '{name} verificou o PR {number} de {repository}: aprovou',
    '{name} verified PR {number} of {repository}: rejected':
      '{name} verificou o PR {number} de {repository}: reprovou',
  },
  'adr.': {
    '{name} reserved ADR {id} ({subject})': '{name} reservou o ADR {id} ({subject})',
  },
  'comando.': {
    '{name} ran `{command}`: stopped (time)': '{name} rodou `{command}`: parado (tempo)',
    '{name} ran `{command}`: stopped (output)': '{name} rodou `{command}`: parado (saída)',
    '{name} ran `{command}`: exit {code}': '{name} rodou `{command}`: saída {code}',
    '{name} started `{command}` in the background': '{name} iniciou `{command}` em segundo plano',
  },
  'trabalho.': {
    '{name} started in the background: {title}': '{name} começou em segundo plano: {title}',
  },
}
