import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { useAtualizacaoServidor } from './servidor/Atualizacao'

export function VersaoNoRodape() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws)
  const { estado } = useAtualizacaoServidor()
  if (!estado) return null
  return (
    <button type="button" className="ajustes-versao" onClick={() => vai(`/w/${ws}/ajustes/servidor`)}>
      {estado.nova && <span className="ajustes-versao-ponto" aria-hidden="true" />}
      {estado.nova
        ? t('settings.page.versionReady', { atual: estado.atual, nova: estado.nova.versao })
        : t('settings.page.version', { atual: estado.atual })}
    </button>
  )
}
