import { type Agent, PROVIDERS } from '@broto/types'
import { type ReactNode, useState } from 'react'
import { api, type TeamMap } from '../../client/api'
import { go } from '../../client/route'
import { useEstado } from '../../client/store'
import { useT } from '../../common/i18n'
import { modelName } from '../../common/Model'
import { changeInBatch, conversationWith, manage } from '../../common/team'
import { useLoad } from '../../hooks/load'
import { Broto } from '../../primitives/Broto'
import { CardWithPointer } from '../../primitives/CardWithPointer'
import { Icon } from '../../primitives/Icon'
import { Menu, type MenuItem } from '../../primitives/Menu'
import { AvatarPerson, DepartmentMark } from '../../primitives/People'
import { useSituations } from './Agents'
import { NewDepartment } from './PeopleList'

export type Agrupa = 'setor' | 'responsavel' | 'nada'

const LIMIT = 7

interface Grupo {
  chave: string
  titulo: string
  marca?: ReactNode
  agentes: Agent[]
}

export function useAgentChannels() {
  const ws = useEstado((e) => e.ws) as string
  const [map, setMap] = useState<TeamMap | null>(null)
  useLoad(
    () =>
      api
        .mapa(ws)
        .then(setMap)
        .catch(() => {}),
    [ws],
    { aviso: (a) => a.tipo === 'conversa' },
  )
  return map
}

export function List({ agentes, agrupa }: { agentes: Agent[]; agrupa: Agrupa }) {
  const { t, plural } = useT()
  const panel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const situations = useSituations()
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [order, setOrder] = useState<'nome' | 'agora'>('agora')
  const [fechados, setClosed] = useState<Set<string>>(new Set())
  const [integers, setIntegers] = useState<Set<string>>(new Set())
  if (!panel) return null

  const toggleIn = (set: typeof setSel) => (id: string) =>
    set((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const list = [...agentes].sort(
    (a, b) =>
      (order === 'agora' ? situations.peso(a) - situations.peso(b) : 0) || a.nome.localeCompare(b.nome),
  )
  const need = list.filter(situations.espera)
  const rest = list.filter((a) => !situations.espera(a))
  const groups: Grupo[] =
    agrupa === 'setor'
      ? [
          ...panel.setores.map((s) => ({
            chave: s.id,
            titulo: s.nome,
            marca: <DepartmentMark setor={s} />,
            agentes: rest.filter((a) => a.setorId === s.id),
          })),
          {
            chave: 'sem',
            titulo: t('team.list.noDepartment'),
            agentes: rest.filter((a) => !panel.setores.some((s) => s.id === a.setorId)),
          },
        ]
      : agrupa === 'responsavel'
        ? [
            ...panel.membros.map((m) => ({
              chave: m.id,
              titulo: m.id === eu ? t('team.org.youSuffix', { name: m.nome }) : m.nome,
              marca: <AvatarPerson nome={m.nome} tamanho={16} />,
              agentes: rest.filter((a) => a.responsavelId === m.id),
            })),
            {
              chave: 'sem',
              titulo: t('team.list.withAdmins'),
              agentes: rest.filter((a) => !a.responsavelId),
            },
          ]
        : [{ chave: 'todos', titulo: t('team.list.agents'), agentes: rest }]
  const visible = groups.filter((g) => g.agentes.length > 0)
  const chosen = panel.agentes.filter((a) => sel.has(a.id))

  const summary = (g: Grupo) => {
    const tones = g.agentes.map((a) => situations.de(a))
    const account = (key: string) => tones.filter((s) => s.chave === key).length
    const working = tones.filter((s) => s.tom === 'ao-vivo').length
    const failed = tones.filter((s) => s.tom === 'erro').length
    const sleeping = account('team.status.sleeping')
    const parts = [
      working ? plural('team.table.working', working) : '',
      failed ? plural('team.table.failed', failed) : '',
      sleeping ? plural('team.table.sleeping', sleeping) : '',
    ].filter(Boolean)
    return parts.length ? parts.join(' · ') : t('team.table.allAvailable')
  }

  const lines = (g: Agent[]) =>
    g.map((a) => (
      <Line
        key={a.id}
        agente={a}
        marcado={sel.has(a.id)}
        escolhendo={sel.size > 0}
        alterna={() => toggleIn(setSel)(a.id)}
      />
    ))

  return (
    <div className="tm-tabela-rolagem">
      {agentes.length === 0 && <p className="tm-nada">{t('team.list.emptyFiltered')}</p>}
      {need.length > 0 && (
        <section className="tm-grupo" aria-label={t('team.table.needsYou')}>
          <button
            type="button"
            className="tm-grupo-topo"
            aria-expanded={!fechados.has('precisa')}
            onClick={() => toggleIn(setClosed)('precisa')}
          >
            <Icon nome={fechados.has('precisa') ? 'direita' : 'baixo'} tamanho={13} />
            <i className="tm-ponto atencao" />
            <strong>{t('team.table.needsYou')}</strong>
            <span>{need.length}</span>
          </button>
          {!fechados.has('precisa') && lines(need)}
        </section>
      )}
      {visible.map((g, i) => {
        const fechado = fechados.has(g.chave)
        const cut = !integers.has(g.chave) && g.agentes.length > LIMIT + 1
        return (
          <section key={g.chave} className="tm-grupo" aria-label={g.titulo}>
            <button
              type="button"
              className="tm-grupo-topo"
              aria-expanded={!fechado}
              onClick={() => toggleIn(setClosed)(g.chave)}
            >
              <Icon nome={fechado ? 'direita' : 'baixo'} tamanho={13} />
              {g.marca}
              <strong>{g.titulo}</strong>
              <span>{g.agentes.length}</span>
              <em>{summary(g)}</em>
            </button>
            {!fechado && i === 0 && (
              <div className="tm-linha tm-cabeca">
                <button type="button" aria-pressed={order === 'nome'} onClick={() => setOrder('nome')}>
                  {t('team.list.col.agent')}
                </button>
                <span>{t('team.list.col.role')}</span>
                <button type="button" aria-pressed={order === 'agora'} onClick={() => setOrder('agora')}>
                  {t('team.table.now')}
                </button>
                <span>{t('team.table.owner')}</span>
                <span>{t('team.table.model')}</span>
              </div>
            )}
            {!fechado && lines(cut ? g.agentes.slice(0, LIMIT) : g.agentes)}
            {!fechado && cut && (
              <button type="button" className="tm-mais-linhas" onClick={() => toggleIn(setIntegers)(g.chave)}>
                {plural('team.table.more', g.agentes.length - LIMIT, { name: g.titulo })}
              </button>
            )}
          </section>
        )
      })}
      {chosen.length > 0 && <BatchBar agentes={chosen} limpa={() => setSel(new Set())} />}
    </div>
  )
}

function Line({
  agente: a,
  marcado,
  escolhendo,
  alterna,
}: {
  agente: Agent
  marcado: boolean
  escolhendo: boolean
  alterna: () => void
}) {
  const { t, plural } = useT()
  const panel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const situations = useSituations()
  if (!panel) return null
  const response = panel.membros.find((m) => m.id === a.responsavelId)
  const can = manage(panel, eu, a)
  const s = situations.de(a)
  const actions: MenuItem[] = [
    { rotulo: t('team.list.action.chat'), icone: 'conversa', faz: () => conversationWith(a) },
    { rotulo: t('team.list.action.profile'), icone: 'usuario', faz: () => go(`/w/${ws}/a/${a.id}`) },
    {
      rotulo: a.pausado ? t('team.list.action.resume') : t('team.list.action.pause'),
      icone: a.pausado ? 'play' : 'pausa',
      desativado: !can,
      faz: () =>
        changeInBatch([a], { pausado: !a.pausado }, (names) =>
          plural(a.pausado ? 'team.list.batch.resumed' : 'team.list.batch.paused', 1, { names }),
        ),
    },
    {
      rotulo: marcado ? t('team.list.action.unselect') : t('team.list.action.select'),
      icone: 'feito',
      separa: true,
      faz: alterna,
    },
  ]
  return (
    <CardWithPointer
      agente={a}
      rapido={false}
      className={`te-linha tm-linha ${marcado ? 'marcada' : ''} ${escolhendo ? 'escolhendo' : ''}`}
    >
      <span className="tm-quem">
        <span className="tm-avatar">
          <Broto
            cor={a.cor}
            agenteId={a.id}
            estado={a.pausado ? 'sleeping' : a.estado}
            expressao={a.expressao}
            tamanho={20}
          />
          <input
            type="checkbox"
            className="caixinha"
            checked={marcado}
            onChange={alterna}
            aria-label={t('team.list.selectOne', { name: a.nome })}
          />
        </span>
        <button type="button" className="tm-abre" onClick={() => go(`/w/${ws}/a/${a.id}`)}>
          {a.nome}
          {panel.workspace.ajustes.principalId === a.id && (
            <>
              {' '}
              <small>{t('team.gallery.main')}</small>
            </>
          )}
        </button>
      </span>
      <span className="tm-corta tm-funcao">{a.funcao}</span>
      <span className={`tm-agora ${s.tom}`}>
        <i />
        <span className="tm-corta">{t(s.chave, { title: s.titulo ?? '' })}</span>
      </span>
      <span className="tm-resp">
        {response ? <AvatarPerson nome={response.nome} tamanho={18} /> : null}
        <span className="tm-corta">
          {response ? (response.id === eu ? t('team.map.you') : response.nome) : t('team.org.admins')}
        </span>
      </span>
      <span className="tm-modelo">
        <span className="tm-corta">{modelName(a.provedor, a.modelo)}</span>
        <Menu itens={actions} rotulo={t('team.list.options', { name: a.nome })} />
      </span>
    </CardWithPointer>
  )
}

function BatchBar({ agentes, limpa }: { agentes: Agent[]; limpa: () => void }) {
  const { t, plural } = useT()
  const panel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [newDepartment, setNewDepartment] = useState(false)
  if (!panel) return null
  const n = agentes.length
  const allPaused = agentes.every((a) => a.pausado)
  const departments: MenuItem[] = [
    ...panel.setores.map(
      (s): MenuItem => ({
        rotulo: s.nome,
        icone: 'pilha',
        faz: () =>
          changeInBatch(agentes, { setorId: s.id }, (names) =>
            plural('team.list.batch.movedDepartment', n, { names, department: s.nome }),
          ),
      }),
    ),
    {
      rotulo: t('team.list.noDepartment'),
      icone: 'x',
      separa: panel.setores.length > 0,
      faz: () =>
        changeInBatch(agentes, { setorId: null }, (names) =>
          plural('team.list.batch.noDepartment', n, { names }),
        ),
    },
    ...(panel.permissoes.includes('equipe.organizar')
      ? [
          {
            rotulo: t('team.list.batch.newDepartment'),
            icone: 'mais' as const,
            faz: () => setNewDepartment(true),
          },
        ]
      : []),
  ]
  const people: MenuItem[] = [
    ...panel.membros.map(
      (m): MenuItem => ({
        rotulo: m.id === eu ? t('team.org.youSuffix', { name: m.nome }) : m.nome,
        icone: 'usuario',
        faz: () =>
          changeInBatch(agentes, { responsavelId: m.id }, (x) =>
            t('team.org.nowLooksAfter', { who: m.id === eu ? t('team.map.you') : m.nome, n: x }),
          ),
      }),
    ),
    {
      rotulo: t('team.list.batch.administrators'),
      icone: 'escudo',
      separa: true,
      faz: () => changeInBatch(agentes, { responsavelId: null }, (x) => t('team.org.adminsNow', { n: x })),
    },
  ]
  const brains: MenuItem[] = PROVIDERS.filter((p) => p.id !== 'demo').flatMap((p) =>
    p.modelos.map(
      (m): MenuItem => ({
        rotulo: `${modelName(p.id, m)} · ${p.nome}`,
        icone: p.local ? 'computador' : 'ia',
        faz: () =>
          changeInBatch(agentes, { provedor: p.id, modelo: m }, (names) =>
            plural('team.list.batch.thinks', n, { names, model: modelName(p.id, m) }),
          ),
      }),
    ),
  )
  return (
    <div className="barra-lote" role="toolbar" aria-label={t('team.list.batch.toolbar')}>
      <strong>{plural('team.count.agents', n)}</strong>
      <Menu
        rotulo={t('team.list.batch.changeAi')}
        itens={brains}
        gatilho={
          <>
            <Icon nome="ia" tamanho={14} /> {t('team.list.batch.changeAi')}
          </>
        }
      />
      <Menu
        rotulo={t('team.list.batch.changeDepartment')}
        itens={departments}
        gatilho={
          <>
            <Icon nome="pilha" tamanho={14} /> {t('team.list.batch.changeDepartment')}
          </>
        }
      />
      <Menu
        rotulo={t('team.list.batch.changeOwner')}
        itens={people}
        gatilho={
          <>
            <Icon nome="usuario" tamanho={14} /> {t('team.list.batch.changeOwner')}
          </>
        }
      />
      <button
        type="button"
        className="botao botao-fantasma botao-p"
        onClick={() =>
          changeInBatch(agentes, { pausado: !allPaused }, (names) =>
            plural(allPaused ? 'team.list.batch.resumed' : 'team.list.batch.paused', n, { names }),
          )
        }
      >
        <Icon nome={allPaused ? 'play' : 'pausa'} tamanho={14} />{' '}
        {allPaused ? t('team.list.action.resume') : t('team.list.action.pause')}
      </button>
      <button type="button" className="botao botao-fantasma botao-p" onClick={limpa}>
        <Icon nome="x" tamanho={14} /> {t('team.list.batch.clear')}
      </button>
      {newDepartment && <NewDepartment agentes={agentes} fecha={() => setNewDepartment(false)} />}
    </div>
  )
}
