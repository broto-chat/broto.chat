import { vai } from '../../cliente/rota'
import { useEstado, usePode } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { Botao } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { DicaTitulo } from '../../primitivas/Pagina'
import { Governanca } from './Governanca'
import { Lista } from './Lista'
import { Mapa } from './Mapa'
import { Organograma } from './Organograma'
import { Pedidos } from './Pedidos'
import { Setores } from './Setores'

const VISTAS: [string, Chave, string][] = [
  ['lista', 'team.views.list', 'menu'],
  ['organograma', 'team.views.orgChart', 'grade'],
  ['mapa', 'team.views.map', 'hash'],
  ['pedidos', 'team.views.requests', 'conversa'],
  ['setores', 'team.views.departments', 'pilha'],
  ['governanca', 'team.views.governance', 'escudo'],
]

export function Equipe({ vista, novoAgente }: { vista: string; novoAgente: () => void }) {
  const { t, plural } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const criaAgente = usePode('agentes.criar')
  if (!painel) return null
  const atual = VISTAS.some((v) => v[0] === vista) ? vista : 'lista'
  return (
    <div className={`pagina pagina-equipe vista-${atual}`}>
      <header className="pagina-topo equipe-topo">
        <div>
          <h1>
            {t('team.title')}
            <DicaTitulo texto={t('team.hint')} />
          </h1>
          <p className="discreto">
            {plural('team.count.people', painel.membros.length)} ·{' '}
            {plural('team.count.agents', painel.agentes.length)}
            {painel.setores.length ? ` · ${plural('team.count.departments', painel.setores.length)}` : ''}
            {painel.escopo !== 'tudo' && (
              <span className="escopo-aviso" title={t('team.scope.hint')}>
                {' '}
                · {painel.escopo === 'setores' ? t('team.scope.departments') : t('team.scope.agents')}
              </span>
            )}
          </p>
        </div>
        {criaAgente && (
          <Botao tipo="principal" icone="mais" pequeno onClick={novoAgente}>
            {t('team.create')}
          </Botao>
        )}
      </header>
      <nav className="vistas-equipe" aria-label={t('team.views.label')}>
        {VISTAS.map(([k, rotulo, i]) => (
          <button
            key={k}
            type="button"
            className={atual === k ? 'sel' : ''}
            aria-current={atual === k ? 'page' : undefined}
            onClick={() => vai(`/w/${ws}/equipe/${k}`)}
          >
            <Icone nome={i} tamanho={14} />
            <span>{t(rotulo)}</span>
          </button>
        ))}
      </nav>
      {atual === 'lista' && <Lista novoAgente={novoAgente} />}
      {atual === 'organograma' && <Organograma />}
      {atual === 'mapa' && <Mapa />}
      {atual === 'pedidos' && <Pedidos />}
      {atual === 'setores' && <Setores />}
      {atual === 'governanca' && <Governanca />}
    </div>
  )
}
