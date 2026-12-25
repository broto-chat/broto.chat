import type { ComputerState } from '@broto/types'
import { useCallback, useState } from 'react'
import { go } from '../../../client/route'
import { useAppState } from '../../../client/store'
import { useT } from '../../../common/i18n'
import { useComputerChanges } from '../../../hooks/bridge'
import { Icon } from '../../../primitives/Icon'
import { appBridge } from '../Computer'
import { percentOf, rangeOf } from './textUpdate'
import { useServerUpdate } from './Update'

const KEY_AFTER = 'broto-atualizacao-depois'
const readAfter = () => {
  try {
    return localStorage.getItem(KEY_AFTER)
  } catch {
    return null
  }
}

function useAppUpdate() {
  const pc = appBridge()
  const [e, setE] = useState<ComputerState | null>(null)
  const reload = useCallback(() => {
    pc?.estado()
      .then(setE)
      .catch(() => {})
  }, [pc])
  useComputerChanges(pc, reload)
  return {
    pc,
    disponivel: e?.atualizacao.disponivel ?? null,
    baixando: e?.atualizacao.baixando ?? null,
  }
}

export function Percentage({ valor }: { valor: number }) {
  const text = `${valor}%`
  return (
    <span className="porcentagem">
      <span className="so-leitor">{text}</span>
      {[...text].map((c, i) => (
        <span key={`${i}-${c}`} className="porcentagem-digito" aria-hidden="true">
          {c}
        </span>
      ))}
    </span>
  )
}

export function UpdatePill() {
  const { t } = useT()
  const ws = useAppState((e) => e.ws)
  const server = useServerUpdate()
  const app = useAppUpdate()
  const [after, setAfter] = useState(readAfter)
  const [ocupado, setBusy] = useState(false)
  const [error, setError] = useState('')
  const f = rangeOf(app.pc ? { disponivel: app.disponivel } : null, server.estado, after)
  const downloading = f?.de === 'app' ? app.baixando : null
  if (!f && !downloading) return null
  const version = downloading?.versao ?? f?.versao ?? ''
  const postpone = () => {
    try {
      localStorage.setItem(KEY_AFTER, version)
    } catch {}
    setAfter(version)
  }
  const update = async () => {
    setBusy(true)
    setError('')
    try {
      if (f?.de === 'app') {
        const r = await app.pc?.atualizaAgora()
        if (r && !r.ok) setError(r.erro ?? t('settings.server.pill.failed'))
      } else await server.aplica()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const percent = percentOf(downloading)
  const updatingServer = f?.de === 'servidor' && f.atualizando
  const ocupada = Boolean(downloading) || updatingServer || ocupado
  const text = error
    ? error
    : downloading
      ? t('settings.server.pill.downloading', { versao: version })
      : updatingServer
        ? t('settings.server.pill.updatingServer')
        : ocupado
          ? t('settings.server.pill.preparing')
          : f?.de === 'app'
            ? t('settings.server.pill.appVersion', { versao: version })
            : t('settings.server.pill.serverVersion', { versao: version })
  const buttonAs = f?.de === 'app' || (f?.de === 'servidor' && f.botao)
  return (
    <section
      className={`pilula-atualizacao${error ? ' com-erro' : ''}${ocupada ? ' ocupada' : ''}`}
      aria-label={t('settings.server.pill.label')}
    >
      <span className="pilula-atualizacao-texto" key={text} role="status">
        {text}
      </span>
      {ocupada ? (
        <span className="pilula-atualizacao-botao" aria-hidden={percent === null}>
          <span className="girando pequeno" aria-hidden="true" />
          {percent !== null && <Percentage valor={percent} />}
        </span>
      ) : buttonAs ? (
        <button type="button" className="pilula-atualizacao-botao" onClick={update}>
          <Icon nome={error ? 'reiniciar' : 'download'} tamanho={14} />
          {error ? t('settings.server.pill.retry') : t('settings.server.pill.update')}
        </button>
      ) : (
        <button
          type="button"
          className="pilula-atualizacao-botao"
          onClick={() => ws && go(`/w/${ws}/ajustes/servidor`)}
        >
          {t('settings.server.pill.seeHow')}
        </button>
      )}
      {!ocupada && (
        <button
          type="button"
          className="pilula-atualizacao-depois"
          aria-label={t('settings.server.pill.later')}
          title={t('settings.server.pill.later')}
          onClick={postpone}
        >
          <Icon nome="x" tamanho={12} />
        </button>
      )}
      {percent !== null && (
        <span className="pilula-atualizacao-barra" aria-hidden="true">
          <span style={{ width: `${percent}%` }} />
        </span>
      )}
    </section>
  )
}
