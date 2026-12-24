import { translate } from '@broto/types'
import { useSyncExternalStore } from 'react'
import { useEvent } from '../ganchos/event'
import { Icon } from './Icon'

interface Notice {
  id: number
  texto: string
  tipo: 'ok' | 'erro'
  saindo?: boolean
  desfazer?: () => void | Promise<void>
}

let list: Notice[] = []
let seq = 0
const listeners = new Set<() => void>()
const issue = () => {
  for (const o of listeners) o()
}

export function noticesNotify(text: string, o: { desfazer?: Notice['desfazer']; erro?: boolean } = {}) {
  const a: Notice = {
    id: ++seq,
    texto: text,
    tipo: o.erro ? 'erro' : 'ok',
    ...(o.desfazer ? { desfazer: o.desfazer } : {}),
  }
  list = [...list.slice(-2), a]
  issue()
  setTimeout(() => fecha(a.id), o.desfazer ? 7000 : o.erro ? 6000 : 3500)
}

export const notifyError = (e: unknown) =>
  noticesNotify((e as Error).message || translate('ui.toast.failed'), { erro: true })

function fecha(id: number) {
  list = list.map((a) => (a.id === id ? { ...a, saindo: true } : a))
  issue()
}

function take(id: number) {
  list = list.filter((a) => a.id !== id)
  issue()
}

export function Notices() {
  const current = useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    () => list,
  )
  useEvent(
    'janela',
    'keydown',
    (e) => {
      const last = current.filter((a) => !a.saindo).at(-1)
      if (e.key === 'Escape' && last && !document.querySelector('.fundo-modal, .balao')) fecha(last.id)
    },
    { ligado: current.length > 0 },
  )
  return (
    <div className="avisos" aria-live="polite">
      {current.map((a) => (
        <div
          key={a.id}
          className={`aviso-tela aviso-${a.tipo}${a.saindo ? ' saindo' : ''}`}
          role={a.tipo === 'erro' ? 'alert' : 'status'}
          onAnimationEnd={(e) => a.saindo && e.target === e.currentTarget && take(a.id)}
        >
          <Icon nome={a.tipo === 'erro' ? 'aviso' : 'ok'} tamanho={15} />
          <span>{a.texto}</span>
          {a.desfazer && (
            <button
              type="button"
              className="aviso-desfazer"
              onClick={async () => {
                fecha(a.id)
                try {
                  await a.desfazer?.()
                  noticesNotify(translate('ui.toast.undone'))
                } catch (e) {
                  notifyError(e)
                }
              }}
            >
              {translate('ui.toast.undo')}
            </button>
          )}
          <button
            type="button"
            className="aviso-fecha"
            aria-label={translate('ui.toast.close')}
            onClick={() => fecha(a.id)}
          >
            <Icon nome="x" tamanho={13} />
          </button>
        </div>
      ))}
    </div>
  )
}
