import { translate } from '@broto/types'
import { useSyncExternalStore } from 'react'
import { useEvento } from '../ganchos/evento'
import { Icone } from './Icone'

interface Aviso {
  id: number
  texto: string
  tipo: 'ok' | 'erro'
  saindo?: boolean
  desfazer?: () => void | Promise<void>
}

let lista: Aviso[] = []
let seq = 0
const ouvintes = new Set<() => void>()
const emite = () => {
  for (const o of ouvintes) o()
}

export function avisa(texto: string, o: { desfazer?: Aviso['desfazer']; erro?: boolean } = {}) {
  const a: Aviso = {
    id: ++seq,
    texto,
    tipo: o.erro ? 'erro' : 'ok',
    ...(o.desfazer ? { desfazer: o.desfazer } : {}),
  }
  lista = [...lista.slice(-2), a]
  emite()
  setTimeout(() => fecha(a.id), o.desfazer ? 7000 : o.erro ? 6000 : 3500)
}

export const avisaErro = (e: unknown) =>
  avisa((e as Error).message || translate('ui.toast.failed'), { erro: true })

function fecha(id: number) {
  lista = lista.map((a) => (a.id === id ? { ...a, saindo: true } : a))
  emite()
}

function tira(id: number) {
  lista = lista.filter((a) => a.id !== id)
  emite()
}

export function Avisos() {
  const atuais = useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    () => lista,
  )
  useEvento(
    'janela',
    'keydown',
    (e) => {
      const ultimo = atuais.filter((a) => !a.saindo).at(-1)
      if (e.key === 'Escape' && ultimo && !document.querySelector('.fundo-modal, .balao')) fecha(ultimo.id)
    },
    { ligado: atuais.length > 0 },
  )
  return (
    <div className="avisos" aria-live="polite">
      {atuais.map((a) => (
        <div
          key={a.id}
          className={`aviso-tela aviso-${a.tipo}${a.saindo ? ' saindo' : ''}`}
          role={a.tipo === 'erro' ? 'alert' : 'status'}
          onAnimationEnd={(e) => a.saindo && e.target === e.currentTarget && tira(a.id)}
        >
          <Icone nome={a.tipo === 'erro' ? 'aviso' : 'ok'} tamanho={15} />
          <span>{a.texto}</span>
          {a.desfazer && (
            <button
              type="button"
              className="aviso-desfazer"
              onClick={async () => {
                fecha(a.id)
                try {
                  await a.desfazer?.()
                  avisa(translate('ui.toast.undone'))
                } catch (e) {
                  avisaErro(e)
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
            <Icone nome="x" tamanho={13} />
          </button>
        </div>
      ))}
    </div>
  )
}
