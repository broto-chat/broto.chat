import type { Agente, Esforco, Provedor } from '@broto/tipos'
import { useRef, useState } from 'react'
import { api } from '../cliente/api'
import { useEstado } from '../cliente/store'
import { useEvento } from '../ganchos/evento'
import { Icone } from '../primitivas/Icone'
import { type Chave, t, useT } from './i18n'

const ESFORCO: [Esforco, Chave][] = [
  ['baixo', 'common.model.low'],
  ['medio', 'common.model.medium'],
  ['alto', 'common.model.high'],
]

export function nomeDoModelo(provedor: Provedor | string, modelo: string) {
  if (provedor === 'demo') return t('common.model.demo')
  if (provedor === 'claude-code') return 'Claude Code'
  if (provedor === 'codex') return 'Codex'
  const m = modelo.match(/^claude-([a-z]+)-(\d+)-(\d+)/)
  if (m) return `${(m[1] ?? '').charAt(0).toUpperCase()}${(m[1] ?? '').slice(1)} ${m[2]}.${m[3]}`
  const gpt = modelo.match(/^gpt-([\d.o]+)(?:-(.+))?$/)
  if (gpt) return `GPT-${gpt[1]}${gpt[2] ? ` ${gpt[2]}` : ''}`
  const local = modelo.match(/^([a-z]+)([\d.]*)(?::(\w+))?/i)
  if (local) {
    const nome = `${(local[1] ?? '').charAt(0).toUpperCase()}${(local[1] ?? '').slice(1)}`
    return [nome, local[2], local[3]?.toUpperCase()].filter(Boolean).join(' ')
  }
  return modelo
}

export function ModeloAgente({ agente, cheio }: { agente: Agente; cheio?: boolean }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const provedores = useEstado((e) => e.painel?.provedores) ?? []
  const [aberto, setAberto] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)
  useEvento(
    'documento',
    'mousedown',
    (e) => {
      if (!caixa.current?.contains(e.target as Node)) setAberto(false)
    },
    { ligado: aberto },
  )
  useEvento('documento', 'keydown', (e) => e.key === 'Escape' && setAberto(false), { ligado: aberto })
  const muda = (d: Partial<Agente>) => api.mudaAgente(ws, agente.id, d).catch(() => {})
  const esforco = t(ESFORCO.find(([k]) => k === agente.esforco)?.[1] ?? 'common.model.medium')
  return (
    <div className={`menu-ancora modelo-agente ${cheio ? 'cheio' : ''}`} ref={caixa}>
      <button
        type="button"
        className="pilula-modelo"
        aria-haspopup="menu"
        aria-expanded={aberto}
        title={t('common.model.brain')}
        onClick={() => setAberto((v) => !v)}
      >
        <Icone nome="ia" tamanho={14} />
        <strong>{nomeDoModelo(agente.provedor, agente.modelo)}</strong>
        {agente.provedor !== 'demo' && <span className="discreto">· {esforco}</span>}
        <Icone nome="baixo" tamanho={13} />
      </button>
      {aberto && (
        <div className="menu menu-modelo" role="menu">
          {provedores.map((p) => (
            <div key={p.id} className="menu-grupo">
              <p className="menu-grupo-titulo">{p.nome}</p>
              {p.modelos.map((m) => {
                const sel = agente.provedor === p.id && agente.modelo === m
                return (
                  <button
                    key={m}
                    type="button"
                    role="menuitemradio"
                    aria-checked={sel}
                    className={sel ? 'sel' : ''}
                    onClick={() => {
                      muda({ provedor: p.id, modelo: m })
                      setAberto(false)
                    }}
                  >
                    <span>{nomeDoModelo(p.id, m)}</span>
                    <span className="discreto mono pequeno">{p.id === 'demo' ? '' : m}</span>
                    {sel && <Icone nome="ok" tamanho={14} />}
                  </button>
                )
              })}
            </div>
          ))}
          {agente.provedor !== 'demo' && (
            <div className="menu-grupo">
              <p className="menu-grupo-titulo">{t('common.model.effort')}</p>
              <div className="segmentos">
                {ESFORCO.map(([k, chave]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={agente.esforco === k}
                    className={agente.esforco === k ? 'sel' : ''}
                    onClick={() => muda({ esforco: k })}
                  >
                    {t(chave)}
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
