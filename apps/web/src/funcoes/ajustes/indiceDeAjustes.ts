import { type Chave, t } from '../../comum/i18n'

export interface AjusteNoIndice {
  titulo: Chave
  caminho: string
  termos?: Chave
}

export const INDICE_DE_AJUSTES: AjusteNoIndice[] = [
  { titulo: 'settings.index.photo.title', caminho: 'conta', termos: 'settings.index.photo.terms' },
  { titulo: 'settings.index.nameEmail.title', caminho: 'conta', termos: 'settings.index.nameEmail.terms' },
  { titulo: 'settings.index.password.title', caminho: 'conta', termos: 'settings.index.password.terms' },
  { titulo: 'settings.index.twoStep.title', caminho: 'conta', termos: 'settings.index.twoStep.terms' },
  { titulo: 'settings.index.sessions.title', caminho: 'conta', termos: 'settings.index.sessions.terms' },
  { titulo: 'settings.index.tokens.title', caminho: 'conta', termos: 'settings.index.tokens.terms' },
  {
    titulo: 'settings.index.agentLanguage.title',
    caminho: 'aparencia',
    termos: 'settings.index.agentLanguage.terms',
  },
  { titulo: 'settings.index.theme.title', caminho: 'aparencia', termos: 'settings.index.theme.terms' },
  { titulo: 'settings.index.pairPhone.title', caminho: 'onde', termos: 'settings.index.pairPhone.terms' },
  { titulo: 'settings.index.whereRuns.title', caminho: 'onde', termos: 'settings.index.whereRuns.terms' },
  {
    titulo: 'settings.index.browserAlerts.title',
    caminho: 'notificacoes',
    termos: 'settings.index.browserAlerts.terms',
  },
  {
    titulo: 'settings.index.emailAlerts.title',
    caminho: 'notificacoes',
    termos: 'settings.index.emailAlerts.terms',
  },
  { titulo: 'settings.index.quiet.title', caminho: 'notificacoes', termos: 'settings.index.quiet.terms' },
  { titulo: 'settings.index.claude.title', caminho: 'ia/claude', termos: 'settings.index.claude.terms' },
  { titulo: 'settings.index.overview.title', caminho: 'inicio', termos: 'settings.index.overview.terms' },
  { titulo: 'settings.index.wsName.title', caminho: 'workspace', termos: 'settings.index.wsName.terms' },
  { titulo: 'settings.index.wsLogo.title', caminho: 'workspace', termos: 'settings.index.wsLogo.terms' },
  { titulo: 'settings.index.wsColor.title', caminho: 'workspace', termos: 'settings.index.wsColor.terms' },
  { titulo: 'settings.index.timezone.title', caminho: 'workspace', termos: 'settings.index.timezone.terms' },
  {
    titulo: 'settings.index.rightHand.title',
    caminho: 'comportamento',
    termos: 'settings.index.rightHand.terms',
  },
  {
    titulo: 'settings.index.agentsTalk.title',
    caminho: 'comportamento',
    termos: 'settings.index.agentsTalk.terms',
  },
  {
    titulo: 'settings.index.howIDid.title',
    caminho: 'comportamento',
    termos: 'settings.index.howIDid.terms',
  },
  {
    titulo: 'settings.index.autonomy.title',
    caminho: 'comportamento/autonomia',
    termos: 'settings.index.autonomy.terms',
  },
  { titulo: 'settings.index.aiAccounts.title', caminho: 'ia', termos: 'settings.index.aiAccounts.terms' },
  { titulo: 'settings.index.accountOrder.title', caminho: 'ia', termos: 'settings.index.accountOrder.terms' },
  { titulo: 'settings.index.voice.title', caminho: 'ia/voz', termos: 'settings.index.voice.terms' },
  { titulo: 'settings.index.usage.title', caminho: 'ia/uso', termos: 'settings.index.usage.terms' },
  { titulo: 'settings.index.monthCap.title', caminho: 'ia/uso', termos: 'settings.index.monthCap.terms' },
  { titulo: 'settings.index.appStore.title', caminho: 'apps/loja', termos: 'settings.index.appStore.terms' },
  {
    titulo: 'settings.index.appAccess.title',
    caminho: 'apps/acesso',
    termos: 'settings.index.appAccess.terms',
  },
  {
    titulo: 'settings.index.integrations.title',
    caminho: 'apps',
    termos: 'settings.index.integrations.terms',
  },
  { titulo: 'settings.index.github.title', caminho: 'apps/github', termos: 'settings.index.github.terms' },
  { titulo: 'settings.index.machines.title', caminho: 'maquinas', termos: 'settings.index.machines.terms' },
  { titulo: 'settings.index.vault.title', caminho: 'cofre', termos: 'settings.index.vault.terms' },
  {
    titulo: 'settings.index.importExport.title',
    caminho: 'time',
    termos: 'settings.index.importExport.terms',
  },
  { titulo: 'settings.index.invite.title', caminho: 'pessoas', termos: 'settings.index.invite.terms' },
  {
    titulo: 'settings.index.memberSees.title',
    caminho: 'pessoas',
    termos: 'settings.index.memberSees.terms',
  },
  { titulo: 'settings.index.roles.title', caminho: 'cargos', termos: 'settings.index.roles.terms' },
  { titulo: 'settings.index.sso.title', caminho: 'sso', termos: 'settings.index.sso.terms' },
  { titulo: 'settings.index.history.title', caminho: 'historico', termos: 'settings.index.history.terms' },
  { titulo: 'settings.index.audit.title', caminho: 'auditoria', termos: 'settings.index.audit.terms' },
  { titulo: 'settings.index.backup.title', caminho: 'workspace', termos: 'settings.index.backup.terms' },
  { titulo: 'settings.index.deleteWs.title', caminho: 'workspace', termos: 'settings.index.deleteWs.terms' },
  { titulo: 'settings.index.newWs.title', caminho: 'workspace', termos: 'settings.index.newWs.terms' },
  {
    titulo: 'settings.index.updateServer.title',
    caminho: 'servidor',
    termos: 'settings.index.updateServer.terms',
  },
  {
    titulo: 'settings.index.serverBackup.title',
    caminho: 'servidor',
    termos: 'settings.index.serverBackup.terms',
  },
  { titulo: 'settings.index.domain.title', caminho: 'servidor', termos: 'settings.index.domain.terms' },
  { titulo: 'settings.index.reach.title', caminho: 'computador', termos: 'settings.index.reach.terms' },
  {
    titulo: 'settings.index.pcBackups.title',
    caminho: 'computador',
    termos: 'settings.index.pcBackups.terms',
  },
  { titulo: 'settings.index.notch.title', caminho: 'computador', termos: 'settings.index.notch.terms' },
]

const normaliza = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

export function buscaAjustes(termo: string, podeAbrir: (secao: string) => boolean): AjusteNoIndice[] {
  const palavras = normaliza(termo).split(/\s+/).filter(Boolean)
  if (!palavras.length) return []
  const achados: { a: AjusteNoIndice; noTitulo: boolean }[] = []
  for (const a of INDICE_DE_AJUSTES) {
    if (!podeAbrir(a.caminho)) continue
    const titulo = normaliza(t(a.titulo))
    const tudo = `${titulo} ${normaliza(a.termos ? t(a.termos) : '')}`
    if (!palavras.every((p) => tudo.includes(p))) continue
    achados.push({ a, noTitulo: palavras.every((p) => titulo.includes(p)) })
  }
  return achados.sort((x, y) => Number(y.noTitulo) - Number(x.noTitulo)).map((x) => x.a)
}
