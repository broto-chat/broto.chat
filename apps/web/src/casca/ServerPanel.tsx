import { useState } from 'react'
import { api } from '../cliente/api'
import { t, useT } from '../comum/i18n'
import { useLoad } from '../ganchos/load'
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
  estado,
  endereco,
  noApp,
}: {
  estado: State
  endereco: string
  noApp: boolean
}) {
  const { t } = useT()
  const online = estado.tipo === 'ok' && infoValid(estado.info)
  const info = online && estado.tipo === 'ok' ? estado.info : null
  const outside = !online && estado.tipo !== 'carregando'
  const text = online
    ? t('shell.server.online')
    : outside
      ? t('shell.server.noAnswer')
      : t('shell.server.checking')
  const version = info ? [info.app, info.versao].filter(Boolean).join(' ') : 'broto.chat'
  const publico = info?.publico && hostOf(info.publico) !== endereco ? info.publico : null
  return (
    <details className="painel-servidor-resumo" open={outside || undefined}>
      <summary>
        <span className={`estado${online ? ' ok' : outside ? ' fora' : ''}`}>{text}</span>
        <span className="painel-servidor-linha">
          {version}
          {endereco ? ` · ${endereco}` : ''}
        </span>
      </summary>
      <ServerPanelList
        versao={version}
        noApp={noApp}
        online={online}
        fora={outside}
        texto={text}
        endereco={endereco}
        publico={publico}
      />
    </details>
  )
}

function ServerPanelList({
  versao,
  noApp,
  online,
  fora,
  texto,
  endereco,
  publico,
}: {
  versao: string
  noApp: boolean
  online: boolean
  fora: boolean
  texto: string
  endereco: string
  publico: string | null
}) {
  const { t } = useT()
  return (
    <dl className="painel-servidor" aria-label={t('shell.server.label')}>
      <dt>{t('shell.server.server')}</dt>
      <dd>{versao}</dd>
      <dt>{t('shell.server.machine')}</dt>
      <dd>{machineOf(noApp)}</dd>
      <dt>{t('shell.server.state')}</dt>
      <dd role="status" className={`estado${online ? ' ok' : fora ? ' fora' : ''}`}>
        {texto}
      </dd>
      <dt>{t('shell.server.address')}</dt>
      {endereco ? (
        <dd className="endereco" title={endereco}>
          {endereco}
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
  return <ServerPanelView estado={state} endereco={location.host} noApp={!!requestTicket()} />
}
