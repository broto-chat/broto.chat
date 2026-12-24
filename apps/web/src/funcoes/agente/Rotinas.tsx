import type { Agent as Ag } from '@broto/types'
import { useState } from 'react'
import { api, type RoutineDetail } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { type Key, useT } from '../../comum/i18n'
import { NewRoutine } from '../../comum/NewRoutine'
import { Broto } from '../../primitivas/Broto'
import { Etiqueta, quando } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'

export function RotinasDoAgente({ agente, rotinas }: { agente: Ag; rotinas: RoutineDetail[] }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [nova, setNova] = useState<{ nome?: string; quando?: string; instrucao?: string } | null>(null)
  const sugestoes: { nome: Key; quando: Key; cron: string; texto: Key }[] = [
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
  if (nova)
    return (
      <div className="pf-estreita">
        <div className="pf-cartao">
          <h2>{t('agent.routines.new')}</h2>
          <NewRoutine agenteId={agente.id} inicial={nova} fecha={() => setNova(null)} />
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
            <button type="button" className="tm-btn claro grande" onClick={() => setNova({})}>
              {t('agent.routines.new')}
            </button>
          </div>
          <section className="pf-secao">
            <h2>{t('agent.routines.suggestions')}</h2>
            <div className="pf-lista">
              {sugestoes.map((s) => (
                <div key={s.cron} className="pf-item">
                  <Icone nome="relogio" tamanho={16} className="papel-texto-agendado" />
                  <span className="pf-item-textos">
                    <span>{t(s.nome)}</span>
                    <small>{t(s.quando)}</small>
                  </span>
                  <button
                    type="button"
                    className="tm-btn mini"
                    onClick={() => setNova({ nome: t(s.nome), quando: s.cron, instrucao: t(s.texto) })}
                  >
                    {t('agent.routines.use')}
                  </button>
                </div>
              ))}
            </div>
          </section>
        </>
      ) : (
        <section className="pf-secao">
          <div className="pf-titulo">
            <h2>{t('agent.routines.title', { name: agente.nome })}</h2>
            <button type="button" className="tm-btn mini" onClick={() => setNova({})}>
              {t('agent.routines.new')}
            </button>
          </div>
          <div className="pf-lista">
            {rotinas.map((r) => (
              <div key={r.id} className="pf-item">
                <Icone nome="relogio" tamanho={16} className="papel-texto-agendado" />
                <span className="pf-item-textos">
                  <span>{r.nome}</span>
                  <small>
                    {r.descricao}
                    {r.proximaEm && r.ativa
                      ? ` · ${t('agent.routines.next', { when: quando(r.proximaEm) })}`
                      : ''}
                  </small>
                </span>
                {r.trustedSource && (
                  <Etiqueta papel="neutro" icone="escudo">
                    {t('work.routines.trust.badge')}
                  </Etiqueta>
                )}
                <button type="button" className="tm-btn mini" onClick={() => api.rodaRotina(ws, r.id)}>
                  {t('agent.routines.run')}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
