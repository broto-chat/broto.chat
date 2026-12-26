import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { SECTION_PERMISSION } from '../../common/sectionPermissions'
import { SettingsTabs } from './SettingsTop'

export function PeopleTabs({
  atual,
  convites,
}: {
  atual: 'pessoas' | 'cargos' | 'convites'
  convites?: number | undefined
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
      rotulo={t('settings.nav.people')}
      atual={atual}
      abas={[
        ...(can('pessoas')
          ? [
              {
                chave: 'pessoas',
                nome: t('settings.people.title'),
                rota: 'pessoas',
                contador: panel?.membros.length,
              },
            ]
          : []),
        ...(can('cargos')
          ? [
              {
                chave: 'cargos',
                nome: t('settings.roles.title'),
                rota: 'cargos',
                contador: panel?.cargosTime.length,
              },
            ]
          : []),
        ...(can('pessoas') && panel?.cargo !== 'member'
          ? [
              {
                chave: 'convites',
                nome: t('settings.people.tab.invites'),
                rota: 'pessoas/convites',
                contador: convites,
              },
            ]
          : []),
      ]}
    />
  )
}
