import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { SECTION_PERMISSION } from '../../common/sectionPermissions'
import { SettingsTabs } from './SettingsTop'

export function HistoryTabs({ current }: { current: 'history' | 'audit' }) {
  const { t } = useT()
  const permissions = useAppState((e) => e.painel?.permissoes) ?? []
  const can = (k: string) => {
    const needs = SECTION_PERMISSION[k]
    return !needs || permissions.includes(needs)
  }
  return (
    <SettingsTabs
      label={t('settings.nav.history')}
      current={current}
      tabs={[
        { chave: 'history', nome: t('settings.history.tab.changes'), rota: 'history' },
        { chave: 'audit', nome: t('settings.nav.audit'), rota: 'audit' },
      ].filter((a) => can(a.chave))}
    />
  )
}
