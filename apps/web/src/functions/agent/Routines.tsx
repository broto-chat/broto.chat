import type { Agent as Ag } from '@broto/types'
import { useState } from 'react'
import { api, type RoutineDetail } from '../../client/api'
import { useAppState } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { NewRoutine } from '../../common/NewRoutine'
import { maintains } from '../../common/team'
import { Broto } from '../../primitives/Broto'
import { Label, when } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'

export function AgentRoutines({
  agente,
  rotinas,
  readOnly,
}: {
  agente: Ag
  rotinas: RoutineDetail[]
  readOnly: boolean
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const me = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const mayChange = (r: RoutineDetail) => !readOnly && !!panel && maintains(panel, me, r, agente)
  const [fresh, setNew] = useState<{ nome?: string; quando?: string; instrucao?: string } | null>(null)
  const suggestions: { nome: Key; quando: Key; cron: string; texto: Key }[] = [
    {
      nome: 'agent.routines.suggestion.morning',
      quando: 'agent.routines.suggestion.morningWhen',
      cron: '0 9 * * 1-5',
      texto: 'agent.routines.suggestion.morningText',
    },
    {
      nome: 'agent.routines.suggestion.night',
      quando: 'agent.routines.suggestion.nightWhen',
      cron: '0 22 * * *',
      texto: 'agent.routines.suggestion.nightText',
    },
  ]
  if (fresh)
    return (
      <div className="pf-estreita">
        <div className="pf-cartao">
          <h2>{t('agent.routines.new')}</h2>
          <NewRoutine agenteId={agente.id} inicial={fresh} fecha={() => setNew(null)} />
        </div>
      </div>
    )
  return (
    <div className="pf-estreita rotinas">
      {rotinas.length === 0 ? (
        <>
          <div className="pf-rotinas-vazio">
            <Broto cor={agente.cor} agenteId={agente.id} expressao={agente.expressao} tamanho={40} />
            <strong>{t('agent.routines.emptyTitle', { name: agente.nome })}</strong>
            <p>{t('agent.routines.empty', { name: agente.nome })}</p>
            {!readOnly && (
              <button type="button" className="tm-btn claro grande" onClick={() => setNew({})}>
                {t('agent.routines.new')}
              </button>
            )}
          </div>
          {!readOnly && (
            <section className="pf-secao">
              <h2>{t('agent.routines.suggestions')}</h2>
              <div className="pf-lista">
                {suggestions.map((s) => (
                  <div key={s.cron} className="pf-item">
                    <Icon nome="relogio" tamanho={16} className="papel-texto-agendado" />
                    <span className="pf-item-textos">
                      <span>{t(s.nome)}</span>
                      <small>{t(s.quando)}</small>
                    </span>
                    <button
                      type="button"
                      className="tm-btn mini"
                      onClick={() => setNew({ nome: t(s.nome), quando: s.cron, instrucao: t(s.texto) })}
                    >
                      {t('agent.routines.use')}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      ) : (
        <section className="pf-secao">
          <div className="pf-titulo">
            <h2>{t('agent.routines.title', { name: agente.nome })}</h2>
            {!readOnly && (
              <button type="button" className="tm-btn mini" onClick={() => setNew({})}>
                {t('agent.routines.new')}
              </button>
            )}
          </div>
          <div className="pf-lista">
            {rotinas.map((r) => (
              <div key={r.id} className="pf-item">
                <Icon nome="relogio" tamanho={16} className="papel-texto-agendado" />
                <span className="pf-item-textos">
                  <span>{r.nome}</span>
                  <small>
                    {r.descricao}
                    {r.proximaEm && r.ativa
                      ? ` · ${t('agent.routines.next', { when: when(r.proximaEm) })}`
                      : ''}
                  </small>
                </span>
                {r.trustedSource && (
                  <Label papel="neutro" icone="escudo">
                    {t('work.routines.trust.badge')}
                  </Label>
                )}
                {r.stoppedAt && !r.ativa ? (
                  <Label papel="neutro">{t('agent.routines.stopped')}</Label>
                ) : (
                  mayChange(r) && (
                    <button type="button" className="tm-btn mini" onClick={() => api.rodaRotina(ws, r.id)}>
                      {t('agent.routines.run')}
                    </button>
                  )
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
