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
  const [preferred, setPreferred] = usePreference<string>('equipe-vista', 'gallery')
  if (!panel) return null
  const fromAgent = vista === 'list' || vista === 'gallery' ? vista : null
  const stored: AgentsView = preferred === 'list' || preferred === 'lista' ? 'list' : 'gallery'
  const other = [...TABS.slice(1), ...MORE].some((v) => v[0] === vista) ? vista : null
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
      {current === 'agents' && (
        <Agents
          vista={fromAgent ?? stored}
          muda={(v) => {
            setPreferred(v)
            ir(v)
          }}
          novoAgente={novoAgente}
          podeCriar={createAgent}
        />
      )}
      {current === 'people' && <PeopleList />}
      {current === 'org-chart' && <OrgChart key={pessoa} pessoa={pessoa} />}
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
