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
  ['agents', 'team.tabs.agents'],
  ['people', 'team.tabs.people'],
  ['org-chart', 'team.views.orgChart'],
]

const MORE: [string, Key, string][] = [
  ['map', 'team.views.map', 'hash'],
  ['requests', 'team.views.requests', 'conversa'],
  ['departments', 'team.views.departments', 'pilha'],
  ['governance', 'team.views.governance', 'escudo'],
]

export function Team({
  view,
  person,
  onNewAgent,
}: {
  view: string
  person?: string | undefined
  onNewAgent: () => void
}) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws) as string
  const createAgent = useCan('agentes.criar')
  const [preferred, setPreferred] = usePreference<string>('equipe-vista', 'gallery')
  if (!panel) return null
  const fromAgent = view === 'list' || view === 'gallery' ? view : null
  const stored: AgentsView = preferred === 'list' || preferred === 'lista' ? 'list' : 'gallery'
  const other = [...TABS.slice(1), ...MORE].some((v) => v[0] === view) ? view : null
  const current = other ?? 'agents'
  const empty = panel.agentes.length === 0
  const ir = (v: string) => go(`/w/${ws}/team${v === 'agents' ? '' : `/${v}`}`)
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
              label={t('team.tabs.more')}
              baseClass="tm-aba-mais"
              className={MORE.some((v) => v[0] === current) ? 'sel' : ''}
              trigger={
                <>
                  {t('team.tabs.more')} <Icon name="baixo" size={12} />
                </>
              }
              items={MORE.map(([k, label, icon]) => ({ rotulo: t(label), icone: icon, faz: () => ir(k) }))}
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
            onClick={onNewAgent}
          >
            {!empty && <Icon name="mais" size={15} />}
            <span>{t('team.new')}</span>
          </button>
        )}
      </header>
      {current === 'agents' && (
        <Agents
          view={fromAgent ?? stored}
          onChange={(v) => {
            setPreferred(v)
            ir(v)
          }}
          onNewAgent={onNewAgent}
          canCreate={createAgent}
        />
      )}
      {current === 'people' && <PeopleList />}
      {current === 'org-chart' && <OrgChart key={person} person={person} />}
      {MORE.some((v) => v[0] === current) && (
        <div className="tm-rolagem">
          <div className="tm-coluna tm-antiga">
            {current === 'map' && <TeamMapView />}
            {current === 'requests' && <Requests />}
            {current === 'departments' && <Departments />}
            {current === 'governance' && <Governance />}
          </div>
        </div>
      )}
    </div>
  )
}
