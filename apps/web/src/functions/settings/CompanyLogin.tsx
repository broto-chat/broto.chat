import { useRef, useState } from 'react'
import { api } from '../../client/api'
import { useAppState } from '../../client/store'
import { useCompanyLogin } from '../../common/companyLogin'
import { useT } from '../../common/i18n'
import { forgetServerReason } from '../../common/serverReason'
import { useEvent } from '../../hooks/event'
import { useWhenChange } from '../../hooks/whenChange'
import { Button, Label } from '../../primitives/base'
import { Line } from '../../primitives/Line'
import { Skeleton } from '../../primitives/States'
import { loginReturn } from './companyLoginReturn'

export function CompanyLogin() {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const team = useAppState((e) => e.painel?.workspace.nome) ?? ''
  const { data, failed, retry } = useCompanyLogin(ws)
  const [back] = useState(() => loginReturn(location.search, document.cookie))
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState(back?.ok === false ? back.reason : null)
  const group = useRef<HTMLElement>(null)
  const shown = failed || Boolean(data?.available)

  useWhenChange([shown], () => {
    if (!shown || !back) return
    history.replaceState(null, '', location.pathname + back.rest)
    document.cookie = forgetServerReason
    group.current?.focus()
  })
  useEvent('janela', 'pageshow', () => setOpening(false))

  if (data && !data.available) return null
  const connect = async () => {
    setOpening(true)
    setError(null)
    try {
      location.assign((await api.connectCompanyLogin(ws)).url)
    } catch (e) {
      setError((e as Error).message)
      setOpening(false)
    }
  }
  const button = (again: boolean) => (
    <Button pequeno tipo={again ? 'principal' : 'secundario'} disabled={opening} onClick={connect}>
      {opening ? t('settings.companyLogin.opening') : t('settings.companyLogin.connect')}
    </Button>
  )
  return (
    <section
      className="grupo-ajustes"
      ref={group}
      tabIndex={-1}
      aria-label={t('settings.companyLogin.group')}
    >
      <h3>{t('settings.companyLogin.group')}</h3>
      {failed ? (
        <div className="lista-ajustes">
          <Line titulo={t('settings.companyLogin.loadFailed')}>
            <Button pequeno tipo="secundario" onClick={retry}>
              {t('ui.states.retry')}
            </Button>
          </Line>
        </div>
      ) : !data ? (
        <Skeleton linhas={2} />
      ) : (
        <div className="lista-ajustes">
          <Line
            titulo={
              <span className="linha">
                {t('settings.companyLogin.title', { team })}
                {data.state === 'again' && <Label papel="atencao">{t('shell.list.needsYou')}</Label>}
                {data.state === 'connected' && (
                  <Label papel="pronto">{t('settings.companyLogin.connected')}</Label>
                )}
              </span>
            }
            texto={
              <>
                {data.state === 'never'
                  ? t('settings.companyLogin.never')
                  : data.state === 'connected'
                    ? t('settings.companyLogin.ready')
                    : data.required
                      ? t('settings.companyLogin.againRequired')
                      : t('settings.companyLogin.again')}
                <code className="login-empresa-provedor">{data.provider}</code>
              </>
            }
          >
            {data.state !== 'connected' && button(data.state === 'again')}
          </Line>
        </div>
      )}
      {back?.ok && (
        <p className="papel-texto-pronto pequeno" role="status">
          {t('settings.companyLogin.done')}
        </p>
      )}
      {error !== null && (
        <div className="erro-texto pequeno" role="alert">
          <p>{t('settings.companyLogin.connectFailed')}</p>
          {error && <p>{error}</p>}
        </div>
      )}
    </section>
  )
}
