import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { SECTION_PERMISSION } from '../../common/sectionPermissions'
import { SettingsTabs } from './SettingsTop'

export function PeopleTabs({
  current,
  invites,
}: {
  current: 'people' | 'roles' | 'invites'
  invites?: number | undefined
}) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const permissions = panel?.permissoes ?? []
  const can = (k: string) => {
    const needs = SECTION_PERMISSION[k]
    return !needs || permissions.includes(needs)
  }
  return (
    <SettingsTabs
      label={t('settings.nav.people')}
      current={current}
      tabs={[
        ...(can('people')
          ? [
              {
                chave: 'people',
                nome: t('settings.people.title'),
                rota: 'people',
                contador: panel?.membros.length,
              },
            ]
          : []),
        ...(can('roles')
          ? [
              {
                chave: 'roles',
                nome: t('settings.roles.title'),
                rota: 'roles',
                contador: panel?.cargosTime.length,
              },
            ]
          : []),
        ...(can('people') && panel?.cargo !== 'member'
          ? [
              {
                chave: 'invites',
                nome: t('settings.people.tab.invites'),
                rota: 'people/invites',
                contador: invites,
              },
            ]
          : []),
      ]}
    />
  )
}
