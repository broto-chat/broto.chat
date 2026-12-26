import { type Key, t } from '../../common/i18n'

export interface IndexAdjustment {
  titulo: Key
  caminho: string
  termos?: Key
}

export const SETTINGS_INDEX: IndexAdjustment[] = [
  { titulo: 'settings.index.photo.title', caminho: 'account', termos: 'settings.index.photo.terms' },
  { titulo: 'settings.index.nameEmail.title', caminho: 'account', termos: 'settings.index.nameEmail.terms' },
  { titulo: 'settings.index.password.title', caminho: 'account', termos: 'settings.index.password.terms' },
  { titulo: 'settings.index.twoStep.title', caminho: 'account', termos: 'settings.index.twoStep.terms' },
  { titulo: 'settings.index.sessions.title', caminho: 'account', termos: 'settings.index.sessions.terms' },
  { titulo: 'settings.index.tokens.title', caminho: 'account', termos: 'settings.index.tokens.terms' },
  {
    titulo: 'settings.index.agentLanguage.title',
    caminho: 'appearance',
    termos: 'settings.index.agentLanguage.terms',
  },
  { titulo: 'settings.index.theme.title', caminho: 'appearance', termos: 'settings.index.theme.terms' },
  { titulo: 'settings.index.pairPhone.title', caminho: 'where', termos: 'settings.index.pairPhone.terms' },
  { titulo: 'settings.index.whereRuns.title', caminho: 'where', termos: 'settings.index.whereRuns.terms' },
  {
    titulo: 'settings.index.browserAlerts.title',
    caminho: 'notifications',
    termos: 'settings.index.browserAlerts.terms',
  },
  {
    titulo: 'settings.index.emailAlerts.title',
    caminho: 'notifications',
    termos: 'settings.index.emailAlerts.terms',
  },
  { titulo: 'settings.index.quiet.title', caminho: 'notifications', termos: 'settings.index.quiet.terms' },
  { titulo: 'settings.index.claude.title', caminho: 'ai/claude', termos: 'settings.index.claude.terms' },
  { titulo: 'settings.index.overview.title', caminho: 'overview', termos: 'settings.index.overview.terms' },
  { titulo: 'settings.index.wsName.title', caminho: 'workspace', termos: 'settings.index.wsName.terms' },
  { titulo: 'settings.index.wsLogo.title', caminho: 'workspace', termos: 'settings.index.wsLogo.terms' },
  { titulo: 'settings.index.wsColor.title', caminho: 'workspace', termos: 'settings.index.wsColor.terms' },
  { titulo: 'settings.index.timezone.title', caminho: 'workspace', termos: 'settings.index.timezone.terms' },
  {
    titulo: 'settings.index.rightHand.title',
    caminho: 'behavior',
    termos: 'settings.index.rightHand.terms',
  },
  {
    titulo: 'settings.index.agentsTalk.title',
    caminho: 'behavior',
    termos: 'settings.index.agentsTalk.terms',
  },
  {
    titulo: 'settings.index.howIDid.title',
    caminho: 'behavior',
    termos: 'settings.index.howIDid.terms',
  },
  {
    titulo: 'settings.index.autonomy.title',
    caminho: 'behavior/autonomy',
    termos: 'settings.index.autonomy.terms',
  },
  { titulo: 'settings.index.aiAccounts.title', caminho: 'ai', termos: 'settings.index.aiAccounts.terms' },
  { titulo: 'settings.index.accountOrder.title', caminho: 'ai', termos: 'settings.index.accountOrder.terms' },
  { titulo: 'settings.index.voice.title', caminho: 'ai/voice', termos: 'settings.index.voice.terms' },
  { titulo: 'settings.index.usage.title', caminho: 'ai/usage', termos: 'settings.index.usage.terms' },
  { titulo: 'settings.index.monthCap.title', caminho: 'ai/usage', termos: 'settings.index.monthCap.terms' },
  { titulo: 'settings.index.appStore.title', caminho: 'apps/store', termos: 'settings.index.appStore.terms' },
  {
    titulo: 'settings.index.appAccess.title',
    caminho: 'apps/access',
    termos: 'settings.index.appAccess.terms',
  },
  {
    titulo: 'settings.index.integrations.title',
    caminho: 'apps',
    termos: 'settings.index.integrations.terms',
  },
  { titulo: 'settings.index.github.title', caminho: 'apps/github', termos: 'settings.index.github.terms' },
  { titulo: 'settings.index.machines.title', caminho: 'machines', termos: 'settings.index.machines.terms' },
  { titulo: 'settings.index.vault.title', caminho: 'vault', termos: 'settings.index.vault.terms' },
  {
    titulo: 'settings.index.importExport.title',
    caminho: 'team',
    termos: 'settings.index.importExport.terms',
  },
  { titulo: 'settings.index.invite.title', caminho: 'people', termos: 'settings.index.invite.terms' },
  {
    titulo: 'settings.index.memberSees.title',
    caminho: 'people',
    termos: 'settings.index.memberSees.terms',
  },
  { titulo: 'settings.index.roles.title', caminho: 'roles', termos: 'settings.index.roles.terms' },
  { titulo: 'settings.index.sso.title', caminho: 'sso', termos: 'settings.index.sso.terms' },
  { titulo: 'settings.index.history.title', caminho: 'history', termos: 'settings.index.history.terms' },
  { titulo: 'settings.index.audit.title', caminho: 'audit', termos: 'settings.index.audit.terms' },
  { titulo: 'settings.index.backup.title', caminho: 'workspace', termos: 'settings.index.backup.terms' },
  { titulo: 'settings.index.deleteWs.title', caminho: 'workspace', termos: 'settings.index.deleteWs.terms' },
  { titulo: 'settings.index.newWs.title', caminho: 'workspace', termos: 'settings.index.newWs.terms' },
  {
    titulo: 'settings.index.updateServer.title',
    caminho: 'server',
    termos: 'settings.index.updateServer.terms',
  },
  {
    titulo: 'settings.index.serverBackup.title',
    caminho: 'server',
    termos: 'settings.index.serverBackup.terms',
  },
  { titulo: 'settings.index.domain.title', caminho: 'server', termos: 'settings.index.domain.terms' },
  { titulo: 'settings.index.reach.title', caminho: 'computer', termos: 'settings.index.reach.terms' },
  {
    titulo: 'settings.index.pcBackups.title',
    caminho: 'computer',
    termos: 'settings.index.pcBackups.terms',
  },
  { titulo: 'settings.index.notch.title', caminho: 'computer', termos: 'settings.index.notch.terms' },
]

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

export function settingsSearch(term: string, canOpen: (section: string) => boolean): IndexAdjustment[] {
  const words = normalize(term).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const findings: { a: IndexAdjustment; noTitulo: boolean }[] = []
  for (const a of SETTINGS_INDEX) {
    if (!canOpen(a.caminho)) continue
    const title = normalize(t(a.titulo))
    const everything = `${title} ${normalize(a.termos ? t(a.termos) : '')}`
    if (!words.every((p) => everything.includes(p))) continue
    findings.push({ a, noTitulo: words.every((p) => title.includes(p)) })
  }
  return findings.sort((x, y) => Number(y.noTitulo) - Number(x.noTitulo)).map((x) => x.a)
}
