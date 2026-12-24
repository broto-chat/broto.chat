import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { PERMISSAO_DA_SECAO } from '../../comum/permissoesDasSecoes'
import { AbasAjustes } from './TopoAjustes'

export function AbasDePessoas({
  atual,
  convites,
}: {
  atual: 'pessoas' | 'cargos' | 'convites'
  convites?: number | undefined
}) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const permissoes = painel?.permissoes ?? []
  const pode = (k: string) => {
    const precisa = PERMISSAO_DA_SECAO[k]
    return !precisa || permissoes.includes(precisa)
  }
  return (
    <AbasAjustes
      rotulo={t('settings.nav.people')}
      atual={atual}
      abas={[
        ...(pode('pessoas')
          ? [
              {
                chave: 'pessoas',
                nome: t('settings.people.title'),
                rota: 'pessoas',
                contador: painel?.membros.length,
              },
            ]
          : []),
        ...(pode('cargos')
          ? [
              {
                chave: 'cargos',
                nome: t('settings.roles.title'),
                rota: 'cargos',
                contador: painel?.cargosTime.length,
              },
            ]
          : []),
        ...(pode('pessoas') && painel?.cargo !== 'member'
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
