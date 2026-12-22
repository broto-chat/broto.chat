import type { Agente as Ag } from '@broto/tipos'
import { useState } from 'react'
import { api, type RotinaD } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { NovaRotina } from '../../comum/NovaRotina'
import { Botao, quando } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'

export function RotinasDoAgente({ agente, rotinas }: { agente: Ag; rotinas: RotinaD[] }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [nova, setNova] = useState(false)
  return (
    <section className="cartao">
      <div className="cartao-topo">
        <h2>{t('agent.routines.title', { name: agente.nome })}</h2>
        <Botao pequeno icone="mais" onClick={() => setNova(true)}>
          {t('agent.routines.new')}
        </Botao>
      </div>
      {nova && <NovaRotina agenteId={agente.id} fecha={() => setNova(false)} />}
      {rotinas.length === 0 && !nova ? (
        <p className="discreto">{t('agent.routines.empty', { name: agente.nome })}</p>
      ) : (
        <ul className="lista-execucoes">
          {rotinas.map((r) => (
            <li key={r.id}>
              <Icone nome="relogio" tamanho={16} className="papel-texto-agendado" />
              <span className="item-textos">
                <span className="item-nome">{r.nome}</span>
                <span className="item-sub">
                  {r.descricao}
                  {r.proximaEm && r.ativa
                    ? ` · ${t('agent.routines.next', { when: quando(r.proximaEm) })}`
                    : ''}
                </span>
              </span>
              <Botao pequeno tipo="fantasma" icone="play" onClick={() => api.rodaRotina(ws, r.id)}>
                {t('agent.routines.run')}
              </Botao>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
