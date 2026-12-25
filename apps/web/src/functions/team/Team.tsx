import { go } from '../../client/route'
import { useAppState, useCan } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { usePreference } from '../../hooks/preference'
import { Icon } from '../../primitives/Icon'
import { Menu } from '../../primitives/Menu'
import { Agents, type AgentsView } from './Agents'
import { Departments } from './Departments'
import { Governance } from './Governance'
import { TeamMapView } from './Map'
import { OrgChart } from './OrgChart'
import { PeopleList } from './PeopleList'
import { Requests } from './Requests'

const TABS: [string, Key][] = [
  ['agentes', 'team.tabs.agents'],
  ['pessoas', 'team.tabs.people'],
  ['organograma', 'team.views.orgChart'],
]

const MORE: [string, Key, string][] = [
  ['mapa', 'team.views.map', 'hash'],
  ['pedidos', 'team.views.requests', 'conversa'],
  ['setores', 'team.views.departments', 'pilha'],
  ['governanca', 'team.views.governance', 'escudo'],
]

export function Team({
  vista,
  pessoa,
  novoAgente,
}: {
  vista: string
  pessoa?: string | undefined
  novoAgente: () => void
}) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws) as string
  const createAgent = useCan('agentes.criar')
  const [preferred, setPreferred] = usePreference<AgentsView>('equipe-vista', 'galeria')
  if (!panel) return null
  const fromAgent = vista === 'lista' || vista === 'galeria' ? vista : null
  const other = [...TABS.slice(1), ...MORE].some((v) => v[0] === vista) ? vista : null
  const current = other ?? 'agentes'
  const empty = panel.agentes.length === 0
  const ir = (v: string) => go(`/w/${ws}/equipe${v === 'agentes' ? '' : `/${v}`}`)
  return (
    <div className={`tm-pagina tm-vista-${current}`}>
      <header className="tm-topo">
        <h1 title={t('team.hint')}>{t('team.title')}</h1>
        <nav className="tm-abas" aria-label={t('team.tabs.label')}>
          {TABS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              className={current === k ? 'sel' : ''}
              aria-current={current === k ? 'page' : undefined}
              onClick={() => ir(k)}
            >
              {t(label)}
            </button>
          ))}
          {!empty && (
            <Menu
              rotulo={t('team.tabs.more')}
              classeBase="tm-aba-mais"
              className={MORE.some((v) => v[0] === current) ? 'sel' : ''}
              gatilho={
                <>
                  {t('team.tabs.more')} <Icon nome="baixo" tamanho={12} />
                </>
              }
              itens={MORE.map(([k, label, icon]) => ({ rotulo: t(label), icone: icon, faz: () => ir(k) }))}
            />
          )}
        </nav>
        {panel.escopo !== 'tudo' && (
          <span className="tm-escopo" title={t('team.scope.hint')}>
            {panel.escopo === 'setores' ? t('team.scope.departments') : t('team.scope.agents')}
          </span>
        )}
        <span className="tm-folga" />
        {createAgent && (
          <button
            type="button"
            className={`tm-btn ${empty ? '' : 'claro tm-novo'}`}
            aria-label={t('team.new')}
            onClick={novoAgente}
          >
            {!empty && <Icon nome="mais" tamanho={15} />}
            <span>{t('team.new')}</span>
          </button>
        )}
      </header>
      {current === 'agentes' && (
        <Agents
          vista={fromAgent ?? preferred}
          muda={(v) => {
            setPreferred(v)
            ir(v)
          }}
          novoAgente={novoAgente}
          podeCriar={createAgent}
        />
      )}
      {current === 'pessoas' && <PeopleList />}
      {current === 'organograma' && <OrgChart key={pessoa} pessoa={pessoa} />}
      {MORE.some((v) => v[0] === current) && (
        <div className="tm-rolagem">
          <div className="tm-coluna tm-antiga">
            {current === 'mapa' && <TeamMapView />}
            {current === 'pedidos' && <Requests />}
            {current === 'setores' && <Departments />}
            {current === 'governanca' && <Governance />}
          </div>
        </div>
      )}
    </div>
  )
}
