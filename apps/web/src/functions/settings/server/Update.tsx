import type { ComputerState, UpdateState } from '@broto/types'
import { useCallback, useState, useSyncExternalStore } from 'react'
import { ApiError, api } from '../../../client/api'
import { go } from '../../../client/route'
import { useAppState } from '../../../client/store'
import { useT } from '../../../common/i18n'
import { useComputerChanges } from '../../../hooks/bridge'
import { useInterval } from '../../../hooks/teamPackage'
import { Button, Interruptor, when } from '../../../primitives/base'
import { Icon } from '../../../primitives/Icon'
import { Line } from '../../../primitives/Line'
import { appBridge } from '../Computer'
import { SettingsTop } from '../SettingsTop'
import { GuidedInstallation } from './GuidedInstallation'
import { ServerHealth } from './ServerHealth'
import { rangeOf, shortNotes, situation } from './textUpdate'

let cache: UpdateState | null = null
let loaded = false
let version = 0
const listeners = new Set<() => void>()
const open = (e: UpdateState | null) => {
  cache = e
  loaded = true
  version++
  if (e?.atualizandoDesde) waitNewVersion(e.atual)
  for (const f of listeners) f()
}
const load = () =>
  api
    .atualizacao()
    .then(open)
    .catch((e) => {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) open(null)
    })

let waiting = false
function waitNewVersion(current: string) {
  if (waiting) return
  waiting = true
  const end = Date.now() + 15 * 60_000
  const check = () => {
    if (Date.now() > end) {
      waiting = false
      void load()
      return
    }
    api
      .infoServidor()
      .then((i) => {
        if (i?.versao && i.versao !== current) location.reload()
        else setTimeout(check, 3000)
      })
      .catch(() => setTimeout(check, 3000))
  }
  setTimeout(check, 3000)
}

function signUpdate(f: () => void) {
  listeners.add(f)
  if (!loaded) void load()
  return () => {
    listeners.delete(f)
  }
}

export function useServerUpdate() {
  useSyncExternalStore(
    signUpdate,
    () => version,
    () => version,
  )
  useInterval(load, 30 * 60_000)
  return {
    estado: cache,
    carregou: loaded,
    procura: () => api.procuraAtualizacao().then(open),
    aplica: () => api.aplicaAtualizacao().then(open),
    mudaAutomatica: (v: boolean) => api.mudaAtualizacao(v).then(open),
  }
}

export function ServerSection() {
  const { t } = useT()
  const { estado: e, carregou, procura, aplica, mudaAutomatica } = useServerUpdate()
  const [busy, setBusy] = useState<'' | 'procura' | 'aplica'>('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const does = (which: 'procura' | 'aplica', f: () => Promise<unknown>) => async () => {
    setBusy(which)
    setError('')
    try {
      await f()
    } catch (x) {
      setError((x as Error).message)
    } finally {
      setBusy('')
    }
  }
  const top = <SettingsTop titulo={t('settings.server.title')} texto={t('settings.server.intro')} />
  if (!carregou) return top
  if (!e)
    return (
      <>
        {top}
        <p className="discreto">{t('settings.server.ownerOnly')}</p>
      </>
    )
  const notes = e.nova ? shortNotes(e.nova.notas) : []
  return (
    <>
      {top}
      <ServerHealth />
      <section className="grupo-ajustes" id="versao-do-servidor">
        <h3>{t('settings.server.version.title')}</h3>
        <div className="lista-ajustes">
          <Line
            titulo={`broto.chat ${e.atual}`}
            texto={
              e.procurouEm
                ? t('settings.server.version.checked', {
                    situacao: situation(e),
                    quando: when(e.procurouEm),
                  })
                : situation(e)
            }
          >
            <span className="linha">
              {e.nova && e.podeAplicar && !e.atualizandoDesde && (
                <Button pequeno tipo="principal" onClick={does('aplica', aplica)} disabled={!!busy}>
                  {busy === 'aplica'
                    ? t('settings.server.version.asking')
                    : e.resultado && !e.resultado.ok
                      ? t('settings.server.version.retry')
                      : t('settings.server.version.updateNow')}
                </Button>
              )}
              {!e.atualizandoDesde && e.modo !== 'nenhum' && (
                <Button pequeno onClick={does('procura', procura)} disabled={!!busy}>
                  {busy === 'procura'
                    ? t('settings.server.version.checking')
                    : t('settings.server.version.checkNow')}
                </Button>
              )}
            </span>
          </Line>
          {error && <p className="erro-texto">{error}</p>}
          {e.modo === 'nenhum' && <p className="discreto">{t('settings.server.version.unknownInstall')}</p>}
          {e.nova && notes.length > 0 && (
            <details className="notas-versao">
              <summary>{t('settings.server.version.whatChanges', { versao: e.nova.versao })}</summary>
              <ul>
                {notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
              <a href={e.nova.endereco} target="_blank" rel="noreferrer noopener">
                {t('settings.server.version.seeAll')}
              </a>
            </details>
          )}
          {e.comando && (
            <Line
              titulo={t('settings.server.howTo.title')}
              texto={e.modo === 'docker' ? t('settings.server.howTo.docker') : t('settings.server.howTo.vps')}
            >
              <div className="comando-maquina">
                <code>{e.comando}</code>
                <button
                  type="button"
                  className="link-botao"
                  onClick={() =>
                    navigator.clipboard?.writeText(e.comando ?? '').then(() => {
                      setCopied(true)
                      setTimeout(() => setCopied(false), 1400)
                    })
                  }
                >
                  {copied ? t('settings.server.copied') : t('settings.server.copy')}
                </button>
              </div>
            </Line>
          )}
          {e.podeAplicar && (
            <Line titulo={t('settings.server.auto.title')} texto={t('settings.server.auto.hint')}>
              <Interruptor
                rotulo={t('settings.server.auto.label')}
                ligado={e.automatica}
                muda={(v) => void mudaAutomatica(v)}
              />
            </Line>
          )}
        </div>
      </section>
      <GuidedInstallation />
    </>
  )
}
