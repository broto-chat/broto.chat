import { type Delegation, type DelegationState, OPEN_DELEGATION } from '@broto/types'
import { useCallback, useState, useSyncExternalStore } from 'react'
import { api } from '../cliente/api'
import { listenNotices, useEstado } from '../cliente/store'
import { Broto } from '../primitivas/Broto'
import { type Papel, quando } from '../primitivas/base'
import { Icone } from '../primitivas/Icone'
import { type Key, useT } from './i18n'

const cache = new Map<string, Delegation>()
let loaded = ''
const listeners = new Set<() => void>()
let listening = false

function enable(ws: string) {
  if (loaded !== ws) {
    loaded = ws
    cache.clear()
    api
      .delegacoes(ws)
      .then((ds) => {
        for (const d of ds) if (!cache.has(d.id)) cache.set(d.id, d)
        for (const f of listeners) f()
      })
      .catch(() => {})
  }
  if (listening) return
  listening = true
  listenNotices((a) => {
    if (a.tipo !== 'delegacao') return
    cache.set(a.delegacao.id, a.delegacao)
    for (const f of listeners) f()
  })
}

export function useDelegation(id: string) {
  const ws = useEstado((e) => e.ws) as string
  const sign = useCallback(
    (f: () => void) => {
      enable(ws)
      listeners.add(f)
      return () => {
        listeners.delete(f)
      }
    },
    [ws],
  )
  const read = () => cache.get(id) ?? null
  return useSyncExternalStore(sign, read, read)
}

export const DELEGATION_STATE: Record<DelegationState, { texto: Key; papel: Papel }> = {
  sent: { texto: 'common.delegation.sent', papel: 'agendado' },
  working: { texto: 'common.delegation.working', papel: 'ao-vivo' },
  needs_info: { texto: 'common.delegation.needsInfo', papel: 'atencao' },
  completed: { texto: 'common.delegation.answered', papel: 'pronto' },
  failed: { texto: 'common.delegation.failed', papel: 'erro' },
  expired: { texto: 'common.delegation.expired', papel: 'erro' },
  canceled: { texto: 'common.delegation.canceled', papel: 'neutro' },
}

export function DelegationCard({ delegacaoId }: { delegacaoId: string }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agents = useEstado((e) => e.painel?.agentes) ?? []
  const d = useDelegation(delegacaoId)
  const [error, setError] = useState('')
  if (!d) return null
  const from = agents.find((a) => a.id === d.deAgenteId)
  const target = agents.find((a) => a.id === d.paraAgenteId)
  const e = DELEGATION_STATE[d.estado]
  const openItem = OPEN_DELEGATION.includes(d.estado)
  return (
    <div className={`cartao-delegacao papel-${e.papel}`}>
      <div className="delegacao-quem">
        {from && <Broto cor={from.cor} agenteId={from.id} expressao={from.expressao} tamanho={18} />}
        <Icone nome="direita" tamanho={12} />
        {target && <Broto cor={target.cor} agenteId={target.id} expressao={target.expressao} tamanho={18} />}
      </div>
      <div className="item-textos">
        <span className="delegacao-titulo">
          {t('common.delegation.asked', { from: from?.nome ?? '?', to: target?.nome ?? '?' })}
          <span className={`delegacao-estado papel-texto-${e.papel}`}>
            {openItem && <span className="ponto-vivo" />}
            {t(e.texto)}
          </span>
        </span>
        <span className="delegacao-pedido">{d.pedido}</span>
        {d.erro && !openItem && <span className="delegacao-erro">{d.erro}</span>}
        {error && <span className="delegacao-erro">{error}</span>}
      </div>
      <span className="delegacao-lado discreto pequeno">
        {openItem ? t('common.delegation.due', { when: quando(d.prazoEm) }) : quando(d.atualizadoEm)}
        {d.espera && openItem && <span> · {t('common.delegation.waits', { name: from?.nome ?? '' })}</span>}
      </span>
      {openItem && (
        <button
          type="button"
          className="botao-icone"
          aria-label={t('common.delegation.cancel')}
          title={t('common.delegation.cancel')}
          onClick={() => api.cancelaDelegacao(ws, d.id).catch((x) => setError((x as Error).message))}
        >
          <Icone nome="x" tamanho={13} />
        </button>
      )}
    </div>
  )
}
