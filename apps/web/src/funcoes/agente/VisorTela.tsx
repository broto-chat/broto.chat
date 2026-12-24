import type { Agent, Run } from '@broto/types'
import { useRef } from 'react'
import { createPortal } from 'react-dom'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { TelaAoVivo } from '../../comum/TelaAoVivo'
import { useEvento } from '../../ganchos/evento'
import { Broto } from '../../primitivas/Broto'
import { hora } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'

export function CorpoDoFazendo({ nome, run }: { nome: string; run?: Run | undefined }) {
  const { t, plural } = useT()
  const recentes = (run?.passos ?? []).slice(-6).reverse()
  const atual = recentes[0]
  return (
    <aside className="vt-lado" aria-label={t('agent.computer.doing', { name: nome })}>
      <h3>{t('agent.computer.doing', { name: nome })}</h3>
      {atual ? (
        <>
          <div className="vt-agora">
            <strong>{atual.texto}</strong>
            <span>{plural('agent.computer.steps', run?.passos.length ?? 0)}</span>
          </div>
          <p className="vt-rotulo">{t('agent.computer.recent')}</p>
          <ol>
            {recentes.map((p, i) => (
              <li key={`${p.em}-${p.texto}`} className={i === 0 && p.estado === 'rodando' ? 'vivo' : ''}>
                <span>{p.texto}</span>
                <time>{hora(p.em)}</time>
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

export function VisorTela({
  agente,
  maquina,
  assumir,
  possoAssumir,
  alterna,
  fecha,
}: {
  agente: Agent
  maquina: { id: string; nome: string }
  assumir: boolean
  possoAssumir: boolean
  alterna: (assumir: boolean) => void
  fecha: () => void
}) {
  const { t, plural } = useT()
  const quadro = useRef<HTMLDivElement>(null)
  const run = useEstado((e) => Object.values(e.execucoes).find((r) => r.agenteId === agente.id))
  const assistindo = useEstado((e) => e.telas[`${maquina.id}:${agente.id}`]?.assistindo ?? 0)
  useEvento('janela', 'keydown', (e) => e.key === 'Escape' && !assumir && fecha())
  const casa = document.querySelector('.app-cartao') ?? document.body
  return createPortal(
    <section className="vt" aria-label={t('agent.computer.screenOf', { name: agente.nome })}>
      <header className="vt-topo">
        <button type="button" className="vt-volta" onClick={fecha}>
          <Icone nome="esquerda" tamanho={16} />
          <Broto cor={agente.cor} agenteId={agente.id} expressao={agente.expressao} tamanho={24} />
          {agente.nome}
        </button>
        <h2>{t('agent.computer.screenOf', { name: agente.nome })}</h2>
        <span className="vt-vivo">{t('agent.overview.live')}</span>
        <span className="vt-maquina">{maquina.nome}</span>
        <span className="tm-folga" />
        <fieldset className="vt-modo" aria-label={t('agent.computer.mode')}>
          <button type="button" aria-pressed={!assumir} onClick={() => alterna(false)}>
            {t('agent.computer.watch')}
          </button>
          <button type="button" aria-pressed={assumir} disabled={!possoAssumir} onClick={() => alterna(true)}>
            {t('agent.overview.takeOver')}
          </button>
        </fieldset>
        <button
          type="button"
          className="vt-ampliar"
          aria-label={t('agent.computer.fullscreen')}
          onClick={() => quadro.current?.requestFullscreen?.()}
        >
          <Icone nome="ampliar" tamanho={16} />
        </button>
      </header>
      <div className="vt-corpo">
        <div className="vt-principal">
          <div className="vt-tela" ref={quadro}>
            <TelaAoVivo key={String(assumir)} maquinaId={maquina.id} agenteId={agente.id} assumir={assumir} />
          </div>
          <p>
            {assumir ? t('agent.computer.controlNote', { name: agente.nome }) : t('agent.computer.watchNote')}
          </p>
          {assistindo > 0 && <p className="vt-gente">{plural('agent.computer.watching', assistindo)}</p>}
        </div>
        <CorpoDoFazendo nome={agente.nome} run={run} />
      </div>
    </section>,
    casa,
  )
}
