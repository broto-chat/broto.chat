import { useState } from 'react'
import { api } from '../cliente/api'
import { t, useT } from '../comum/i18n'
import { useCarrega } from '../ganchos/carga'
import { pedeBilhete } from './EntrarNesteComputador'

type Info = Awaited<ReturnType<typeof api.infoServidor>>
type Estado = { tipo: 'carregando' } | { tipo: 'ok'; info: Info } | { tipo: 'fora' }

export function maquinaDe(noApp: boolean) {
  return noApp ? t('shell.server.thisComputerApp') : t('shell.server.browser')
}

export function infoValida(info: unknown): info is Info {
  if (!info || typeof info !== 'object') return false
  const i = info as Record<string, unknown>
  return i.ok === true && typeof i.app === 'string' && i.app !== ''
}

export function hostDe(endereco: string) {
  try {
    return new URL(endereco).host
  } catch {
    return endereco
  }
}

export function PainelServidorVista({
  estado,
  endereco,
  noApp,
}: {
  estado: Estado
  endereco: string
  noApp: boolean
}) {
  const { t } = useT()
  const online = estado.tipo === 'ok' && infoValida(estado.info)
  const info = online && estado.tipo === 'ok' ? estado.info : null
  const fora = !online && estado.tipo !== 'carregando'
  const texto = online
    ? t('shell.server.online')
    : fora
      ? t('shell.server.noAnswer')
      : t('shell.server.checking')
  const versao = info ? [info.app, info.versao].filter(Boolean).join(' ') : 'broto.chat'
  const publico = info?.publico && hostDe(info.publico) !== endereco ? info.publico : null
  return (
    <details className="painel-servidor-resumo" open={fora || undefined}>
      <summary>
        <span className={`estado${online ? ' ok' : fora ? ' fora' : ''}`}>{texto}</span>
        <span className="painel-servidor-linha">
          {versao}
          {endereco ? ` · ${endereco}` : ''}
        </span>
      </summary>
      <PainelServidorLista
        versao={versao}
        noApp={noApp}
        online={online}
        fora={fora}
        texto={texto}
        endereco={endereco}
        publico={publico}
      />
    </details>
  )
}

function PainelServidorLista({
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
      <dd>{maquinaDe(noApp)}</dd>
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

export function PainelServidor() {
  const [estado, setEstado] = useState<Estado>({ tipo: 'carregando' })
  useCarrega(
    (vivo) =>
      api
        .infoServidor()
        .then((info) => vivo() && setEstado(infoValida(info) ? { tipo: 'ok', info } : { tipo: 'fora' }))
        .catch(() => vivo() && setEstado({ tipo: 'fora' })),
    [],
  )
  return <PainelServidorVista estado={estado} endereco={location.host} noApp={!!pedeBilhete()} />
}
