import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { SECTION_PERMISSION } from '../../comum/sectionPermissions'
import { AbasAjustes } from './TopoAjustes'

export function AbasDoHistorico({ atual }: { atual: 'historico' | 'auditoria' }) {
  const { t } = useT()
  const permissoes = useEstado((e) => e.painel?.permissoes) ?? []
  const pode = (k: string) => {
    const precisa = SECTION_PERMISSION[k]
    return !precisa || permissoes.includes(precisa)
  }
  return (
    <AbasAjustes
      rotulo={t('settings.nav.history')}
      atual={atual}
      abas={[
        { chave: 'historico', nome: t('settings.history.tab.changes'), rota: 'historico' },
        { chave: 'auditoria', nome: t('settings.nav.audit'), rota: 'auditoria' },
      ].filter((a) => pode(a.chave))}
    />
  )
}
