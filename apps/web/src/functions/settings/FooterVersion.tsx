import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { useServerUpdate } from './server/Update'

export function FooterVersion() {
  const { t } = useT()
  const ws = useAppState((e) => e.ws)
  const { estado } = useServerUpdate()
  if (!estado) return null
  return (
    <button type="button" className="ajustes-versao" onClick={() => go(`/w/${ws}/ajustes/servidor`)}>
      {estado.nova && <span className="ajustes-versao-ponto" aria-hidden="true" />}
      {estado.nova
        ? t('settings.page.versionReady', { atual: estado.atual, nova: estado.nova.versao })
        : t('settings.page.version', { atual: estado.atual })}
    </button>
  )
}
