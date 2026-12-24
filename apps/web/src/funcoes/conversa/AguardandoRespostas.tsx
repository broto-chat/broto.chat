import type { Agent, Run } from '@broto/types'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { emPausa, quandoVolta } from '../../comum/emPausa'
import { useT } from '../../comum/i18n'
import { Broto } from '../../primitivas/Broto'
import { Icone } from '../../primitivas/Icone'

const ROSTOS = 4

interface Linha {
  run: Run
  agente: Agent | undefined
  espera: boolean
  pausa: boolean
  detalhe: string
}

export function AguardandoRespostas({ ativas }: { ativas: Run[] }) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const fuso = useEstado((e) => e.painel?.workspace.ajustes.fuso) ?? 'America/Sao_Paulo'
  const [aberto, setAberto] = useState(false)
  if (!ativas.length) return null
  const agora = Date.now()
  const linhas: Linha[] = ativas.map((run) => {
    const pausa = Boolean(emPausa(run, agora))
    return {
      run,
      agente: agentes.find((x) => x.id === run.agenteId),
      espera: run.estado === 'waiting',
      pausa,
      detalhe: pausa
        ? t('chat.working.resumeFrom', { quando: quandoVolta(run, fuso, agora) })
        : run.estado === 'queued'
          ? t('chat.working.starting')
          : (run.passos.at(-1)?.texto.replace(/`/g, '') ?? run.titulo),
    }
  })
  const titulo = (l: Linha) =>
    l.espera
      ? t('chat.working.waitingForYou')
      : l.pausa
        ? t('chat.working.paused')
        : t('chat.working.working')
  const para = (l: Linha) => (
    <button type="button" className="botao botao-secundario botao-p" onClick={() => api.para(ws, l.run.id)}>
      {t('chat.working.stop')}
    </button>
  )
  const rosto = (l: Linha, tamanho: number) =>
    l.agente && (
      <Broto
        key={l.run.id}
        cor={l.agente.cor}
        agenteId={l.agente.id}
        estado={l.agente.estado}
        expressao={l.agente.expressao}
        tamanho={tamanho}
      />
    )
  const [unica] = linhas
  if (linhas.length === 1 && unica)
    return (
      <section className="vivo-lista" aria-live="polite">
        <div className={`vivo-linha ${unica.espera ? 'espera' : ''}`}>
          {rosto(unica, 28)}
          <div className="vivo-textos">
            <strong>
              {titulo(unica)}
              {!unica.espera && !unica.pausa && <Reticencias />}
            </strong>
            <span>
              {unica.agente ? `${unica.agente.nome} · ` : ''}
              {unica.detalhe}
            </span>
            {!unica.espera && !unica.pausa && <span className="vivo-barra" aria-hidden="true" />}
          </div>
          {!unica.espera && para(unica)}
        </div>
      </section>
    )
  const trabalhando = linhas.filter((l) => !l.espera && !l.pausa)
  const esperando = linhas.filter((l) => l.espera).length
  const pausadas = linhas.filter((l) => l.pausa && !l.espera).length
  const contagens = [
    trabalhando.length ? plural('chat.working.group', trabalhando.length) : '',
    esperando ? plural('chat.working.groupWaiting', esperando) : '',
    pausadas ? plural('chat.working.groupPaused', pausadas) : '',
  ].filter(Boolean)
  const nomes = [...new Set(linhas.flatMap((l) => (l.agente ? [l.agente.nome] : [])))].join(', ')
  return (
    <section className={`vivo-grupo ${esperando ? 'espera' : ''}`} aria-live="polite">
      <button
        type="button"
        className="vivo-resumo"
        aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
      >
        <span className="vivo-rostos" aria-hidden="true">
          {linhas.slice(0, ROSTOS).map((l) => rosto(l, 22))}
        </span>
        <strong>
          {contagens.join(' · ')}
          {trabalhando.length > 0 && <Reticencias />}
        </strong>
        <span className="vivo-nomes">{nomes}</span>
        <Icone nome={aberto ? 'baixo' : 'cima'} tamanho={14} />
      </button>
      {aberto && (
        <ul className="vivo-detalhes">
          {linhas.map((l) => (
            <li key={l.run.id} className={l.espera ? 'espera' : ''}>
              {rosto(l, 20)}
              <strong>{l.agente?.nome}</strong>
              <span title={l.detalhe}>{l.espera || l.pausa ? `${titulo(l)} · ${l.detalhe}` : l.detalhe}</span>
              {!l.espera && para(l)}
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
