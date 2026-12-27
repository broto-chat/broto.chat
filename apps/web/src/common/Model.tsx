import type { Agent, Effort, Provider } from '@broto/types'
import { useRef, useState } from 'react'
import { api } from '../client/api'
import { useAppState } from '../client/store'
import { useEvent } from '../hooks/event'
import { Icon } from '../primitives/Icon'
import { type Key, t, useT } from './i18n'

const EFFORT: [Effort, Key][] = [
  ['low', 'common.model.low'],
  ['medium', 'common.model.medium'],
  ['high', 'common.model.high'],
]

export function modelName(provider: Provider | string, model: string) {
  if (provider === 'demo') return t('common.model.demo')
  if (provider === 'claude-code') return 'Claude Code'
  if (provider === 'codex') return 'Codex'
  const m = model.match(/^claude-([a-z]+)-(\d+)-(\d+)/)
  if (m) return `${(m[1] ?? '').charAt(0).toUpperCase()}${(m[1] ?? '').slice(1)} ${m[2]}.${m[3]}`
  const gpt = model.match(/^gpt-([\d.o]+)(?:-(.+))?$/)
  if (gpt) return `GPT-${gpt[1]}${gpt[2] ? ` ${gpt[2]}` : ''}`
  const local = model.match(/^([a-z]+)([\d.]*)(?::(\w+))?/i)
  if (local) {
    const name = `${(local[1] ?? '').charAt(0).toUpperCase()}${(local[1] ?? '').slice(1)}`
    return [name, local[2], local[3]?.toUpperCase()].filter(Boolean).join(' ')
  }
  return model
}

export function ModelAgent({ agent, full }: { agent: Agent; full?: boolean }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const providers = useAppState((e) => e.painel?.provedores) ?? []
  const [open, setOpen] = useState(false)
  const inbox = useRef<HTMLDivElement>(null)
  useEvent(
    'documento',
    'mousedown',
    (e) => {
      if (!inbox.current?.contains(e.target as Node)) setOpen(false)
    },
    { ligado: open },
  )
  useEvent('documento', 'keydown', (e) => e.key === 'Escape' && setOpen(false), { ligado: open })
  const change = (d: Partial<Agent>) => api.mudaAgente(ws, agent.id, d).catch(() => {})
  const effort = t(EFFORT.find(([k]) => k === agent.esforco)?.[1] ?? 'common.model.medium')
  return (
    <div className={`menu-ancora modelo-agente ${full ? 'cheio' : ''}`} ref={inbox}>
      <button
        type="button"
        className="pilula-modelo"
        aria-haspopup="menu"
        aria-expanded={open}
        title={t('common.model.brain')}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="ia" size={14} />
        <strong>{modelName(agent.provedor, agent.modelo)}</strong>
        {agent.provedor !== 'demo' && <span className="discreto">· {effort}</span>}
        <Icon name="baixo" size={13} />
      </button>
      {open && (
        <div className="menu menu-modelo" role="menu">
          {providers.map((p) => (
            <div key={p.id} className="menu-grupo">
              <p className="menu-grupo-titulo">{p.nome}</p>
              {p.modelos.map((m) => {
                const sel = agent.provedor === p.id && agent.modelo === m
                return (
                  <button
                    key={m}
                    type="button"
                    role="menuitemradio"
                    aria-checked={sel}
                    className={sel ? 'sel' : ''}
                    onClick={() => {
                      change({ provedor: p.id, modelo: m })
                      setOpen(false)
                    }}
                  >
                    <span>{modelName(p.id, m)}</span>
                    <span className="discreto mono pequeno">{p.id === 'demo' ? '' : m}</span>
                    {sel && <Icon name="ok" size={14} />}
                  </button>
                )
              })}
            </div>
          ))}
          {agent.provedor !== 'demo' && (
            <div className="menu-grupo">
              <p className="menu-grupo-titulo">{t('common.model.effort')}</p>
              <div className="segmentos">
                {EFFORT.map(([k, key]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={agent.esforco === k}
                    className={agent.esforco === k ? 'sel' : ''}
                    onClick={() => change({ esforco: k })}
                  >
                    {t(key)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
