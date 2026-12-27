import { useState } from 'react'
import { api } from '../client/api'
import { t, useT } from '../common/i18n'
import { useLoad } from '../hooks/load'
import { requestTicket } from './SignInOnThisComputer'

type Info = Awaited<ReturnType<typeof api.infoServidor>>
type State = { tipo: 'carregando' } | { tipo: 'ok'; info: Info } | { tipo: 'fora' }

export function machineOf(inApp: boolean) {
  return inApp ? t('shell.server.thisComputerApp') : t('shell.server.browser')
}

export function infoValid(info: unknown): info is Info {
  if (!info || typeof info !== 'object') return false
  const i = info as Record<string, unknown>
  return i.ok === true && typeof i.app === 'string' && i.app !== ''
}

export function hostOf(address: string) {
  try {
    return new URL(address).host
  } catch {
    return address
  }
}

export function ServerPanelView({
  state,
  address,
  inApp,
}: {
  state: State
  address: string
  inApp: boolean
}) {
  const { t } = useT()
  const online = state.tipo === 'ok' && infoValid(state.info)
  const info = online && state.tipo === 'ok' ? state.info : null
  const outside = !online && state.tipo !== 'carregando'
  const text = online
    ? t('shell.server.online')
    : outside
      ? t('shell.server.noAnswer')
      : t('shell.server.checking')
  const version = info ? [info.app, info.versao].filter(Boolean).join(' ') : 'broto.chat'
  const isPublic = info?.publico && hostOf(info.publico) !== address ? info.publico : null
  return (
    <details className="painel-servidor-resumo" open={outside || undefined}>
      <summary>
        <span className={`estado${online ? ' ok' : outside ? ' fora' : ''}`}>{text}</span>
        <span className="painel-servidor-linha">
          {version}
          {address ? ` · ${address}` : ''}
        </span>
      </summary>
      <ServerPanelList
        version={version}
        inApp={inApp}
        online={online}
        outside={outside}
        text={text}
        address={address}
        publico={isPublic}
      />
    </details>
  )
}

function ServerPanelList({
  version,
  inApp,
  online,
  outside,
  text,
  address,
  publico,
}: {
  version: string
  inApp: boolean
  online: boolean
  outside: boolean
  text: string
  address: string
  publico: string | null
}) {
  const { t } = useT()
  return (
    <dl className="painel-servidor" aria-label={t('shell.server.label')}>
      <dt>{t('shell.server.server')}</dt>
      <dd>{version}</dd>
      <dt>{t('shell.server.machine')}</dt>
      <dd>{machineOf(inApp)}</dd>
      <dt>{t('shell.server.state')}</dt>
      <dd role="status" className={`estado${online ? ' ok' : outside ? ' fora' : ''}`}>
        {text}
      </dd>
      <dt>{t('shell.server.address')}</dt>
      {address ? (
        <dd className="endereco" title={address}>
          {address}
        </dd>
      ) : (
        <dd className="endereco suave">{t('shell.server.thisComputer')}</dd>
      )}
      {publico && (
        <>
          <dt>{t('shell.server.public')}</dt>
          <dd className="endereco" title={publico}>
            {publico}
          </dd>
        </>
      )}
    </dl>
  )
}

export function ServerPanel() {
  const [state, setState] = useState<State>({ tipo: 'carregando' })
  useLoad(
    (alive) =>
      api
        .infoServidor()
        .then((info) => alive() && setState(infoValid(info) ? { tipo: 'ok', info } : { tipo: 'fora' }))
        .catch(() => alive() && setState({ tipo: 'fora' })),
    [],
  )
  return <ServerPanelView state={state} address={location.host} inApp={!!requestTicket()} />
}
