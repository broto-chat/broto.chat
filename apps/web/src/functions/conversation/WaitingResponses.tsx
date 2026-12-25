import type { Agent, Run } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { paused, rollbackWhen } from '../../common/paused'
import { Broto } from '../../primitives/Broto'
import { Icon } from '../../primitives/Icon'

const FACES = 4

interface Line {
  run: Run
  agente: Agent | undefined
  espera: boolean
  pausa: boolean
  detalhe: string
}

export function WaitingResponses({ ativas }: { ativas: Run[] }) {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const timezone = useAppState((e) => e.painel?.workspace.ajustes.fuso) ?? 'America/Sao_Paulo'
  const [open, setOpen] = useState(false)
  if (!ativas.length) return null
  const now = Date.now()
  const lines: Line[] = ativas.map((run) => {
    const pause = Boolean(paused(run, now))
    return {
      run,
      agente: agents.find((x) => x.id === run.agenteId),
      espera: run.estado === 'waiting',
      pausa: pause,
      detalhe: pause
        ? t('chat.working.resumeFrom', { quando: rollbackWhen(run, timezone, now) })
        : run.estado === 'queued'
          ? t('chat.working.starting')
          : (run.passos.at(-1)?.texto.replace(/`/g, '') ?? run.titulo),
    }
  })
  const title = (l: Line) =>
    l.espera
      ? t('chat.working.waitingForYou')
      : l.pausa
        ? t('chat.working.paused')
        : t('chat.working.working')
  const target = (l: Line) => (
    <button type="button" className="botao botao-secundario botao-p" onClick={() => api.para(ws, l.run.id)}>
      {t('chat.working.stop')}
    </button>
  )
  const face = (l: Line, size: number) =>
    l.agente && (
      <Broto
        key={l.run.id}
        cor={l.agente.cor}
        agenteId={l.agente.id}
        estado={l.agente.estado}
        expressao={l.agente.expressao}
        tamanho={size}
      />
    )
  const [single] = lines
  if (lines.length === 1 && single)
    return (
      <section className="vivo-lista" aria-live="polite">
        <div className={`vivo-linha ${single.espera ? 'espera' : ''}`}>
          {face(single, 28)}
          <div className="vivo-textos">
            <strong>
              {title(single)}
              {!single.espera && !single.pausa && <Reticencias />}
            </strong>
            <span>
              {single.agente ? `${single.agente.nome} · ` : ''}
              {single.detalhe}
            </span>
            {!single.espera && !single.pausa && <span className="vivo-barra" aria-hidden="true" />}
          </div>
          {!single.espera && target(single)}
        </div>
      </section>
    )
  const working = lines.filter((l) => !l.espera && !l.pausa)
  const waiting = lines.filter((l) => l.espera).length
  const pausadas = lines.filter((l) => l.pausa && !l.espera).length
  const counts = [
    working.length ? plural('chat.working.group', working.length) : '',
    waiting ? plural('chat.working.groupWaiting', waiting) : '',
    pausadas ? plural('chat.working.groupPaused', pausadas) : '',
  ].filter(Boolean)
  const names = [...new Set(lines.flatMap((l) => (l.agente ? [l.agente.nome] : [])))].join(', ')
  return (
    <section className={`vivo-grupo ${waiting ? 'espera' : ''}`} aria-live="polite">
      <button type="button" className="vivo-resumo" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="vivo-rostos" aria-hidden="true">
          {lines.slice(0, FACES).map((l) => face(l, 22))}
        </span>
        <strong>
          {counts.join(' · ')}
          {working.length > 0 && <Reticencias />}
        </strong>
        <span className="vivo-nomes">{names}</span>
        <Icon nome={open ? 'baixo' : 'cima'} tamanho={14} />
      </button>
      {open && (
        <ul className="vivo-detalhes">
          {lines.map((l) => (
            <li key={l.run.id} className={l.espera ? 'espera' : ''}>
              {face(l, 20)}
              <strong>{l.agente?.nome}</strong>
              <span title={l.detalhe}>{l.espera || l.pausa ? `${title(l)} · ${l.detalhe}` : l.detalhe}</span>
              {!l.espera && target(l)}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Reticencias() {
  return (
    <span className="reticencias" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  )
}
