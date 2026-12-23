import { type Agente as Ag, nomeModo } from '@broto/tipos'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { camadasDoAgente, Efeito, EscolheModo, heranca, Regras, Temporario } from '../../primitivas/Autonomia'
import { Salvar, useSalva } from './comum'

export function AutonomiaAgente({ agente }: { agente: Ag }) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const { salva, estado } = useSalva(agente)
  if (!painel) return null
  const ws = painel.workspace
  const setor = painel.setores.find((s) => s.id === agente.setorId) ?? null
  const cima = heranca(ws.ajustes.autonomia, setor)
  const pode = painel.permissoes.includes('autonomia.gerenciar')
  const pol = agente.autonomia
  const muda = (p: typeof pol) => salva({ autonomia: p })
  return (
    <section className="cartao coluna-larga">
      <div className="cartao-topo">
        <h2>{t('agent.autonomy.title')}</h2>
        <Salvar {...estado} />
      </div>
      <p className="discreto pequeno">
        {pode
          ? t('agent.autonomy.can', {
              name: agente.nome,
              ceiling: nomeModo(ws.ajustes.autonomia.teto).toLowerCase(),
            })
          : t('agent.autonomy.cannot')}
      </p>
      <EscolheModo
        valor={pol.modo}
        herdado={{ modo: cima.modo, de: cima.de }}
        teto={ws.ajustes.autonomia.teto}
        desativado={!pode}
        muda={(m) => muda({ ...pol, modo: m })}
      />
      <Temporario politica={pol} teto={ws.ajustes.autonomia.teto} desativado={!pode} muda={muda} />
      <details className="detalhe-regras">
        <summary>
          {t('agent.autonomy.rules', { name: agente.nome })}
          {pol.regras.length > 0 && <span className="discreto"> · {pol.regras.length}</span>}
        </summary>
        <Regras politica={pol} herdadas={cima.regras} desativado={!pode} muda={muda} />
      </details>
      <p className="secao-titulo">{t('agent.autonomy.effect')}</p>
      <Efeito camadas={camadasDoAgente(agente, ws, painel.setores)} />
    </section>
  )
}
