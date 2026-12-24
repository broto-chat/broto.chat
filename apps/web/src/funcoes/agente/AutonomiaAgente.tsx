import { type Agent as Ag, MODES, modeOf, modeOrder } from '@broto/types'
import { useState } from 'react'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { heranca, Temporario } from '../../primitivas/Autonomia'
import { Icone } from '../../primitivas/Icone'
import { Salvar, useSalva } from './comum'

export function AutonomiaAgente({ agente }: { agente: Ag }) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const { salva, estado } = useSalva(agente)
  const [liberando, setLiberando] = useState(false)
  if (!painel) return null
  const ws = painel.workspace
  const setor = painel.setores.find((s) => s.id === agente.setorId) ?? null
  const cima = heranca(ws.ajustes.autonomia, setor)
  const pode = painel.permissoes.includes('autonomia.gerenciar')
  const pol = agente.autonomia
  const teto = ws.ajustes.autonomia.teto
  const muda = (p: typeof pol) => salva({ autonomia: p })
  const vale = modeOf(pol) ?? cima.modo
  const atual = MODES.find((m) => m.id === vale)
  const temporario = Boolean(pol.temporario && pol.temporario.ate > Date.now())
  return (
    <section className="pf-secao">
      <div className="pf-titulo">
        <h2>{t('agent.autonomy.title')}</h2>
        <Salvar {...estado} />
      </div>
      <div className="pf-cartao autonomia">
        <div className="pf-autonomia-linha">
          <fieldset className="segmentado" aria-label={t('agent.autonomy.title')} disabled={!pode}>
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={vale === m.id}
                className={vale === m.id ? 'sel' : ''}
                disabled={modeOrder(m.id) > modeOrder(teto)}
                title={m.descricao}
                onClick={() => muda({ ...pol, modo: m.id })}
              >
                {m.nome}
              </button>
            ))}
          </fieldset>
          <span className="tm-folga" />
          {!temporario && (
            <button
              type="button"
              className="tm-btn"
              disabled={!pode}
              aria-expanded={liberando}
              onClick={() => setLiberando((v) => !v)}
            >
              <Icone nome="relogio" tamanho={15} />
              {t('agent.autonomy.forAWhile')}
            </button>
          )}
        </div>
        <p className="pf-suave">
          {atual ? atual.curto.charAt(0).toUpperCase() + atual.curto.slice(1) : ''}.{' '}
          {pol.modo === null ? (
            t('agent.autonomy.inherited', { from: cima.de })
          ) : (
            <button type="button" className="tm-link sublinhado" onClick={() => muda({ ...pol, modo: null })}>
              {t('agent.autonomy.useInherited')}
            </button>
          )}
          {!pode && ` ${t('agent.autonomy.cannot')}`}
        </p>
        {(temporario || liberando) && (
          <Temporario politica={pol} teto={teto} desativado={!pode} muda={muda} />
        )}
      </div>
    </section>
  )
}
