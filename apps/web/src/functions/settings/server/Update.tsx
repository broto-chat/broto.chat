import type { ComputerState, UpdateState } from '@broto/types'
import { useCallback, useState, useSyncExternalStore } from 'react'
import { ApiError, api } from '../../../client/api'
import { go } from '../../../client/route'
import { useAppState } from '../../../client/store'
import { useT } from '../../../common/i18n'
import { useComputerChanges } from '../../../hooks/bridge'
import { useInterval } from '../../../hooks/teamPackage'
import { Button, Interruptor, Label, when } from '../../../primitives/base'
import { Icon } from '../../../primitives/Icon'
import { Line } from '../../../primitives/Line'
import { Recolhivel } from '../../../primitives/Recolhivel'
import { appBridge } from '../Computer'
import { SettingsTop } from '../SettingsTop'
import { GuidedInstallation } from './GuidedInstallation'
import { ServerHealth } from './ServerHealth'
import { changeItems, rangeOf, shortNotes, situation } from './textUpdate'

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
  const { t, plural } = useT()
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
  const top = <SettingsTop title={t('settings.server.title')} text={t('settings.server.intro')} />
  if (!carregou) return top
  if (!e)
    return (
      <>
        {top}
        <p className="discreto">{t('settings.server.ownerOnly')}</p>
      </>
    )
  const ready = Boolean(e.nova && !e.atualizandoDesde && (!e.resultado || e.resultado.ok))
  const changes = changeItems(e.nova?.notas ?? '')
  const notes = changes.length ? changes.slice(0, 8) : shortNotes(e.nova?.notas ?? '')
  return (
    <>
      {top}
      <section className="grupo-ajustes" id="versao-do-servidor">
        <h3>{t('settings.server.version.title')}</h3>
        <div className="lista-ajustes">
          <Line
            title={
              <span className="versao-nome">
                <Icon name="servidor" size={18} />
                {`broto.chat ${e.atual}`}
                {ready && e.nova && (
                  <Label kind="ao-vivo">
                    {t('settings.server.version.readyBadge', { versao: e.nova.versao })}
                  </Label>
                )}
              </span>
            }
            text={
              ready && e.procurouEm
                ? t('settings.server.version.checkedOnly', { quando: when(e.procurouEm) })
                : e.procurouEm
                  ? t('settings.server.version.checked', {
                      situacao: situation(e),
                      quando: when(e.procurouEm),
                    })
                  : situation(e)
            }
          >
            <span className="linha">
              {!e.atualizandoDesde && e.modo !== 'nenhum' && (
                <Button pequeno tipo="fantasma" onClick={does('procura', procura)} disabled={!!busy}>
                  {busy === 'procura'
                    ? t('settings.server.version.checking')
                    : t('settings.server.version.checkNow')}
                </Button>
              )}
              {e.nova && e.podeAplicar && !e.atualizandoDesde && (
                <Button pequeno tipo="principal" onClick={does('aplica', aplica)} disabled={!!busy}>
                  {busy === 'aplica'
                    ? t('settings.server.version.asking')
                    : e.resultado && !e.resultado.ok
                      ? t('settings.server.version.retry')
                      : t('settings.server.version.updateNow')}
                </Button>
              )}
            </span>
          </Line>
          {error && <p className="erro-texto">{error}</p>}
          {e.modo === 'nenhum' && <p className="discreto">{t('settings.server.version.unknownInstall')}</p>}
          {e.nova && notes.length > 0 && (
            <Recolhivel
              title={t('settings.server.version.whatChanges', { versao: e.nova.versao })}
              summary={
                changes.length > 0 ? plural('settings.server.version.news', changes.length) : undefined
              }
            >
              <ul>
                {notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
              <a href={e.nova.endereco} target="_blank" rel="noreferrer noopener">
                {t('settings.server.version.seeAll')}
              </a>
            </Recolhivel>
          )}
          {e.comando && (
            <Line
              title={t('settings.server.howTo.title')}
              text={e.modo === 'docker' ? t('settings.server.howTo.docker') : t('settings.server.howTo.vps')}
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
            <Line title={t('settings.server.auto.title')} text={t('settings.server.auto.hint')}>
              <Interruptor
                label={t('settings.server.auto.label')}
                enabled={e.automatica}
                onChange={(v) => void mudaAutomatica(v)}
              />
            </Line>
          )}
        </div>
      </section>
      <ServerHealth />
      <div className="recolhivel-grupo">
        <Recolhivel
          title={t('settings.server.install.another')}
          summary={t('settings.server.install.anotherHint')}
        >
          <GuidedInstallation withoutTitle />
        </Recolhivel>
      </div>
    </>
  )
}
