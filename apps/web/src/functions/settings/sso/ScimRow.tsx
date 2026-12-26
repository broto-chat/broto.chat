import { screenLocale } from '@broto/types'
import { useState } from 'react'
import { api } from '../../../client/api'
import { useT } from '../../../common/i18n'
import { useLoad } from '../../../hooks/load'
import { Button, Interruptor } from '../../../primitives/base'
import { Icon } from '../../../primitives/Icon'
import { Line } from '../../../primitives/Line'
import { Recolhivel } from '../../../primitives/Recolhivel'

export function ScimRow({ ws, ligado, muda }: { ws: string; ligado: boolean; muda: (v: boolean) => void }) {
  const { t } = useT()
  const [info, setInfo] = useState<Awaited<ReturnType<typeof api.scim>> | null>(null)
  const [fresh, setNew] = useState('')
  const [copied, setCopied] = useState(false)
  const [revoke, setRevoke] = useState(false)
  const load = () =>
    api
      .scim(ws)
      .then(setInfo)
      .catch(() => {})
  useLoad(load, [ws])
  const when = (ms: number) =>
    new Date(ms).toLocaleString(screenLocale(), { dateStyle: 'short', timeStyle: 'short' })
  return (
    <Recolhivel
      titulo={t('settings.scim.title')}
      resumo={t(ligado ? 'settings.scim.on' : 'settings.scim.off')}
    >
      <div className="lista-ajustes">
        <Line titulo={t('settings.scim.label')} texto={t('settings.scim.hint')}>
          <Interruptor rotulo={t('settings.scim.label')} ligado={ligado} muda={muda} />
        </Line>
        {info && (
          <Line titulo={t('settings.scim.address.title')} texto={t('settings.scim.address.hint')}>
            <code className="sso-url">{info.url}</code>
          </Line>
        )}
        <Line
          titulo={t('settings.scim.token.title')}
          texto={
            info?.token
              ? t('settings.scim.token.created', { quando: when(info.token.criadoEm) }) +
                (info.token.usadoEm
                  ? t('settings.scim.token.used', { quando: when(info.token.usadoEm) })
                  : t('settings.scim.token.unused'))
              : t('settings.scim.token.none')
          }
        >
          <div className="linha">
            <Button
              pequeno
              tipo="secundario"
              onClick={async () => {
                const r = await api.scimToken(ws)
                setNew(r.token)
                setCopied(false)
                load()
              }}
            >
              {info?.token ? t('settings.scim.token.another') : t('settings.scim.token.generate')}
            </Button>
            {info?.token && (
              <Button
                pequeno
                tipo="fantasma"
                className={revoke ? 'perigo' : ''}
                onClick={async () => {
                  if (!revoke) {
                    setRevoke(true)
                    setTimeout(() => setRevoke(false), 3000)
                    return
                  }
                  await api.scimRevoga(ws)
                  setNew('')
                  setRevoke(false)
                  load()
                }}
              >
                {revoke ? t('settings.scim.token.revokeAgain') : t('settings.scim.token.revoke')}
              </Button>
            )}
          </div>
        </Line>
        {fresh && (
          <output className="scim-token">
            <p className="pequeno">
              <Icon nome="aviso" tamanho={12} /> {t('settings.scim.token.copyNow')}
            </p>
            <div className="linha">
              <code className="sso-url">{fresh}</code>
              <Button
                pequeno
                tipo="secundario"
                icone={copied ? 'ok' : 'copiar'}
                onClick={async () => {
                  await navigator.clipboard?.writeText(fresh).catch(() => {})
                  setCopied(true)
                }}
              >
                {copied ? t('settings.scim.copied') : t('settings.scim.copy')}
              </Button>
            </div>
          </output>
        )}
      </div>
    </Recolhivel>
  )
}
