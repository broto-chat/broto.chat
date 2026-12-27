import type { Agent, Run } from '@broto/types'
import { useRef } from 'react'
import { createPortal } from 'react-dom'
import { useAppState } from '../client/store'
import { useEvent } from '../hooks/event'
import { Broto } from '../primitives/Broto'
import { baseHour } from '../primitives/base'
import { Icon } from '../primitives/Icon'
import { useT } from './i18n'
import { LiveScreen } from './LiveScreen'

export function DoingBody({ name: nome, run }: { name: string; run?: Run | undefined }) {
  const { t, plural } = useT()
  const recent = (run?.passos ?? []).slice(-6).reverse()
  const current = recent[0]
  return (
    <aside className="vt-lado" aria-label={t('agent.computer.doing', { name: nome })}>
      <h3>{t('agent.computer.doing', { name: nome })}</h3>
      {current ? (
        <>
          <div className="vt-agora">
            <strong>{current.texto}</strong>
            <span>{plural('agent.computer.steps', run?.passos.length ?? 0)}</span>
          </div>
          <p className="vt-rotulo">{t('agent.computer.recent')}</p>
          <ol>
            {recent.map((p, i) => (
              <li key={`${p.em}-${p.texto}`} className={i === 0 && p.estado === 'rodando' ? 'vivo' : ''}>
                <span>{p.texto}</span>
                <time>{baseHour(p.em)}</time>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className="vt-nada">{t('agent.computer.idle', { name: nome })}</p>
      )}
    </aside>
  )
}

export function ScreenViewer({
  agent,
  machine,
  assume,
  canAssume,
  onToggle,
  onClose,
}: {
  agent: Agent
  machine: { id: string; nome: string }
  assume: boolean
  canAssume: boolean
  onToggle: (assume: boolean) => void
  onClose: () => void
}) {
  const { t, plural } = useT()
  const board = useRef<HTMLDivElement>(null)
  const run = useAppState((e) => Object.values(e.execucoes).find((r) => r.agenteId === agent.id))
  const assistindo = useAppState((e) => e.telas[`${machine.id}:${agent.id}`]?.assistindo ?? 0)
  useEvent('janela', 'keydown', (e) => e.key === 'Escape' && !assume && onClose())
  const matches = document.querySelector('.app-cartao') ?? document.body
  return createPortal(
    <section className="vt" aria-label={t('agent.computer.screenOf', { name: agent.nome })}>
      <header className="vt-topo">
        <button type="button" className="vt-volta" onClick={onClose}>
          <Icon name="esquerda" size={16} />
          <Broto color={agent.cor} agentId={agent.id} expression={agent.expressao} size={24} />
          {agent.nome}
        </button>
        <h2>{t('agent.computer.screenOf', { name: agent.nome })}</h2>
        <span className="vt-vivo">{t('agent.overview.live')}</span>
        <span className="vt-maquina">{machine.nome}</span>
        <span className="tm-folga" />
        <fieldset className="vt-modo" aria-label={t('agent.computer.mode')}>
          <button type="button" aria-pressed={!assume} onClick={() => onToggle(false)}>
            {t('agent.computer.watch')}
          </button>
          <button type="button" aria-pressed={assume} disabled={!canAssume} onClick={() => onToggle(true)}>
            {t('agent.overview.takeOver')}
          </button>
        </fieldset>
        <button
          type="button"
          className="vt-ampliar"
          aria-label={t('agent.computer.fullscreen')}
          onClick={() => board.current?.requestFullscreen?.()}
        >
          <Icon name="ampliar" size={16} />
        </button>
      </header>
      <div className="vt-corpo">
        <div className="vt-principal">
          <div className="vt-tela" ref={board}>
            <LiveScreen key={String(assume)} machineId={machine.id} agentId={agent.id} assume={assume} />
          </div>
          <p>
            {assume ? t('agent.computer.controlNote', { name: agent.nome }) : t('agent.computer.watchNote')}
          </p>
          {assistindo > 0 && <p className="vt-gente">{plural('agent.computer.watching', assistindo)}</p>}
        </div>
        <DoingBody name={agent.nome} run={run} />
      </div>
    </section>,
    matches,
  )
}
