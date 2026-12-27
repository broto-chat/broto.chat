import type { Agent } from '@broto/types'
import { useState } from 'react'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { MODELS } from '../../common/agentModels'
import { agentSituation } from '../../common/agentSituation'
import { useT } from '../../common/i18n'
import { requestsByAgent } from '../../common/requests'
import { isWorking, personName } from '../../common/team'
import { Broto } from '../../primitives/Broto'
import { Icon } from '../../primitives/Icon'
import { Menu } from '../../primitives/Menu'
import { Galeria } from './Galeria'
import { type Agrupa, List } from './List'

export type AgentsView = 'gallery' | 'list'
type Filter = 'todos' | 'trabalhando' | 'esperando'

export function useSituations() {
  const panel = useAppState((e) => e.painel)
  const inbox = useAppState((e) => e.caixa)
  const runs = useAppState((e) => e.execucoes)
  const requests = requestsByAgent(inbox?.itens, panel?.aprovacoes ?? [])
  const wait = (a: Agent) => {
    const p = requests.get(a.id)
    return !a.pausado && !!p && p !== 'falha'
  }
  return {
    pedidos: requests,
    espera: wait,
    de: (a: Agent) =>
      agentSituation(
        a,
        requests.get(a.id),
        Object.values(runs).find((e) => e.agenteId === a.id && e.estado === 'running')?.titulo,
      ),
    peso: (a: Agent) =>
      wait(a)
        ? 0
        : isWorking(a)
          ? 1
          : requests.get(a.id) === 'falha' || a.estado === 'failed'
            ? 2
            : a.pausado || a.estado === 'sleeping'
              ? 4
              : 3,
  }
}

export function Agents({
  view,
  onChange,
  onNewAgent,
  canCreate,
}: {
  view: AgentsView
  onChange: (v: AgentsView) => void
  onNewAgent: () => void
  canCreate: boolean
}) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const situations = useSituations()
  const [filter, setFilter] = useState<Filter>('todos')
  const [search, setSearch] = useState('')
  const [my, setMy] = useState(false)
  const [withoutOwner, setWithoutOwner] = useState(false)
  const [group, setGroup] = useState<Agrupa>('setor')
  if (!panel) return null
  if (panel.agentes.length === 0) return <WithoutAgents onNewAgent={onNewAgent} canCreate={canCreate} />

  const term = search.trim().toLowerCase()
  const tests: Record<Filter, (a: Agent) => boolean> = {
    todos: () => true,
    trabalhando: isWorking,
    esperando: situations.espera,
  }
  const agents = panel.agentes
    .filter(tests[filter])
    .filter((a) => !my || a.responsavelId === eu)
    .filter((a) => !withoutOwner || !a.responsavelId)
    .filter(
      (a) =>
        !term ||
        a.nome.toLowerCase().includes(term) ||
        a.funcao.toLowerCase().includes(term) ||
        (personName(panel, a.responsavelId) ?? '').toLowerCase().includes(term),
    )
  const marked = (yes: boolean) => (yes ? 'feito' : 'x')

  const bar = (
    <div className="tm-barra">
      <fieldset className="tm-seg" aria-label={t('team.filter.label')}>
        {(['todos', 'trabalhando', 'esperando'] as const).map((f) => {
          const n = panel.agentes.filter(tests[f]).length
          const label = {
            todos: t('team.filter.all'),
            trabalhando: t('team.filter.working'),
            esperando: t('team.filter.waiting'),
          }[f]
          return (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {label}
              <span className={f === 'esperando' && n > 0 && view === 'list' ? 'tm-pede' : ''}>{n}</span>
            </button>
          )
        })}
      </fieldset>
      <fieldset className="tm-seg" aria-label={t('team.view.label')}>
        {(['gallery', 'list'] as const).map((v) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => onChange(v)}>
            {v === 'gallery' ? t('team.view.gallery') : t('team.view.list')}
          </button>
        ))}
      </fieldset>
      {(
        [
          [my, t('team.list.pill.mine'), setMy],
          [withoutOwner, t('team.list.withAdmins'), setWithoutOwner],
        ] as const
      ).map(
        ([active, label, set]) =>
          active && (
            <button
              key={label}
              type="button"
              className="tm-btn mini"
              aria-label={t('team.filter.remove', { name: label })}
              onClick={() => set(false)}
            >
              {label}
              <Icon name="x" size={12} />
            </button>
          ),
      )}
      <span className="tm-folga" />
      {view === 'list' && (
        <Menu
          label={t('team.table.options')}
          icon="filtro"
          className="tm-filtrar"
          items={[
            { rotulo: t('team.list.pill.mine'), icone: marked(my), faz: () => setMy((v) => !v) },
            {
              rotulo: t('team.list.withAdmins'),
              icone: marked(withoutOwner),
              faz: () => setWithoutOwner((v) => !v),
            },
            {
              rotulo: t('team.list.groupDepartment'),
              icone: marked(group === 'setor'),
              separa: true,
              faz: () => setGroup('setor'),
            },
            {
              rotulo: t('team.list.groupOwner'),
              icone: marked(group === 'responsavel'),
              faz: () => setGroup('responsavel'),
            },
            {
              rotulo: t('team.list.groupNone'),
              icone: marked(group === 'nada'),
              faz: () => setGroup('nada'),
            },
          ]}
        />
      )}
      <label className="tm-busca">
        <Icon name="busca" size={15} />
        <input
          type="search"
          placeholder={t('team.list.search')}
          aria-label={t('team.list.searchLabel')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
    </div>
  )

  if (view === 'list')
    return (
      <>
        {bar}
        <List agents={agents} group={agents.length ? group : 'nada'} />
      </>
    )
  return (
    <div className="tm-rolagem">
      <div className="tm-coluna">
        {bar}
        <Galeria agents={agents} onNewAgent={canCreate ? onNewAgent : null} />
      </div>
    </div>
  )
}

function WithoutAgents({ onNewAgent, canCreate }: { onNewAgent: () => void; canCreate: boolean }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  return (
    <div className="tm-vazio">
      <div className="tm-vazio-conteudo">
        <Broto color="ouro" size={150} follow interactive />
        <h2>{t('team.empty.title')}</h2>
        <p>{t('team.empty.text')}</p>
        {canCreate && (
          <>
            <button type="button" className="tm-btn claro grande" onClick={onNewAgent}>
              {t('team.empty.create')}
            </button>
            <span className="tm-vazio-ou">{t('team.empty.ready')}</span>
            <div className="tm-fichas">
              {MODELS.filter((m) => m.id !== 'zero').map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="tm-ficha"
                  onClick={() => go(`/w/${ws}/new/${m.id}`)}
                >
                  <Broto color={m.cor} size={28} />
                  {m.funcao ? t(m.funcao) : ''}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
