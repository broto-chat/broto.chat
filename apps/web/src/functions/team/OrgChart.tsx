import { agentColor } from '@broto/tokens'
import { type Agent, createCycle, type Department, modeName, modeOf } from '@broto/types'
import { type DragEvent, type ReactNode, useRef, useState } from 'react'
import { api } from '../../client/api'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { changeInBatch, manage, type Node, tree } from '../../common/team'
import { WithWho } from '../../common/WithWho'
import { useFocus } from '../../hooks/dom'
import { Broto } from '../../primitives/Broto'
import { Segmented } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { Modal } from '../../primitives/Modal'
import { noticesNotify, notifyError } from '../../primitives/Notices'
import { AvatarPerson, ROLE_NAME } from '../../primitives/People'
import { useSituations } from './Agents'

type Drag = { tipo: 'agente' | 'setor'; id: string }
const TYPE = 'application/x-broto-equipe'

const getDrag = (e: DragEvent): Drag | null => {
  try {
    return JSON.parse(e.dataTransfer.getData(TYPE)) as Drag
  } catch {
    return null
  }
}

const setDrag = (e: DragEvent, drag: Drag) => e.dataTransfer.setData(TYPE, JSON.stringify(drag))

function useTarget(accept: (a: Drag) => boolean, drop: (a: Drag) => void) {
  const [about, setAbout] = useState(false)
  return {
    sobre: about,
    props: {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes(TYPE)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setAbout(true)
      },
      onDragLeave: () => setAbout(false),
      onDrop: (e: DragEvent) => {
        setAbout(false)
        const a = getDrag(e)
        if (!a || !accept(a)) return
        e.preventDefault()
        e.stopPropagation()
        drop(a)
      },
    },
  }
}

export function OrgChart({ person }: { person?: string | undefined }) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const [mode, setMode] = useState<'pessoa' | 'setor'>(person ? 'pessoa' : 'setor')
  const [organize, setOrganize] = useState<Agent | null>(null)
  if (!panel) return null
  const main = panel.agentes.find((a) => a.id === panel.workspace.ajustes.principalId)
  return (
    <div className="tm-rolagem">
      <section className="tm-coluna tm-org">
        <div className="tm-barra">
          <Segmented
            label={t('team.org.modeLabel')}
            value={mode}
            onChange={setMode}
            options={[
              { valor: 'pessoa', texto: t('team.org.byPerson') },
              { valor: 'setor', texto: t('team.org.byDepartment') },
            ]}
          />
          <span className="tm-folga" />
          <span
            className="tm-dica"
            title={mode === 'pessoa' ? t('team.org.tipPerson') : t('team.org.tipDepartment')}
          >
            {t('team.org.dragTip')}
          </span>
        </div>
        <div className="tm-org-raiz">
          <div className="tm-no">
            <span className="tm-logo">
              <Icon name="broto" size={16} />
            </span>
            <span className="tm-no-textos">
              <strong>{panel.workspace.nome}</strong>
              <small>{t('team.org.workspace')}</small>
            </span>
          </div>
          {main && (
            <>
              <span className="tm-fio" />
              <button type="button" className="tm-no" onClick={() => setOrganize(main)}>
                <Broto
                  color={main.cor}
                  agentId={main.id}
                  expression={main.expressao}
                  state={main.estado}
                  size={32}
                />
                <span>{t('team.org.withYou', { name: main.nome })}</span>
              </button>
            </>
          )}
        </div>
        {mode === 'pessoa' ? (
          <ByPerson onOrganize={setOrganize} focus={person} />
        ) : (
          <ByDepartment onOrganize={setOrganize} />
        )}
      </section>
      {organize && (
        <Modal
          title={t('team.org.organize', { name: organize.nome })}
          text={organize.funcao || undefined}
          onClose={() => setOrganize(null)}
        >
          <WithWho agent={organize} compact />
        </Modal>
      )}
    </div>
  )
}

export function ByPerson({
  onOrganize,
  focus: foco,
}: {
  onOrganize: (a: Agent) => void
  focus?: string | undefined
}) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  if (!panel) return null
  const ofDepartment = (a: Agent) => panel.setores.find((s) => s.id === a.setorId)
  const columns = panel.membros
    .map((m) => ({
      membro: m,
      agentes: panel.agentes.filter(
        (a) => a.responsavelId === m.id || (!a.responsavelId && ofDepartment(a)?.responsavelId === m.id),
      ),
    }))
    .filter(
      (c) =>
        c.agentes.length ||
        c.membro.cargo === 'owner' ||
        panel.setores.some((s) => s.responsavelId === c.membro.id),
    )
  const withoutNobody = panel.agentes.filter((a) => !a.responsavelId && !ofDepartment(a)?.responsavelId)
  return (
    <div className="org-colunas">
      {columns.map(({ membro: m, agentes }) => (
        <PersonColumn
          key={m.id}
          id={m.id}
          focada={m.id === foco}
          title={m.id === eu ? t('team.org.youSuffix', { name: m.nome }) : m.nome}
          name={m.nome}
          sub={ROLE_NAME[m.cargo]}
          mark={<AvatarPerson name={m.nome} size={26} you={m.id === eu} />}
        >
          <Tree agents={agentes} onOrganize={onOrganize} />
        </PersonColumn>
      ))}
      {(withoutNobody.length > 0 || panel.agentes.length === 0) && (
        <PersonColumn
          id={null}
          title={t('team.org.admins')}
          sub={t('team.org.adminsSub')}
          mark={
            <span className="org-icone">
              <Icon name="escudo" size={14} />
            </span>
          }
        >
          {withoutNobody.length ? (
            <Tree agents={withoutNobody} onOrganize={onOrganize} />
          ) : (
            <p className="discreto pequeno org-vazio">{t('team.org.nobody')}</p>
          )}
        </PersonColumn>
      )}
    </div>
  )
}

function PersonColumn({
  id,
  title,
  name: nome,
  sub,
  mark,
  focada = false,
  children,
}: {
  focada?: boolean
  id: string | null
  title: string
  name?: string
  sub: string
  mark: ReactNode
  children: ReactNode
}) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const header = useRef<HTMLDivElement>(null)
  useFocus(() => (focada ? header.current : null), [focada])
  const target = useTarget(
    (a) => a.tipo === 'agente',
    (a) => {
      const agentEntry = panel?.agentes.find((x) => x.id === a.id)
      if (!agentEntry || !panel || agentEntry.responsavelId === id) return
      if (!manage(panel, eu, agentEntry))
        return noticesNotify(t('team.org.onlyOwner', { name: agentEntry.nome }), { erro: true })
      changeInBatch([agentEntry], { responsavelId: id }, (n) =>
        id ? t('team.org.nowLooksAfter', { who: nome ?? title, n }) : t('team.org.adminsNow', { n }),
      )
    },
  )
  return (
    <div className="org-coluna">
      <div
        ref={header}
        tabIndex={focada ? -1 : undefined}
        className={`org-no org-pessoa ${target.sobre ? 'alvo-drop' : ''}`}
        {...target.props}
      >
        {mark}
        <span className="org-textos">
          <strong>{title}</strong>
          <span className="discreto pequeno">{sub}</span>
        </span>
      </div>
      <div className="org-galhos">{children}</div>
    </div>
  )
}

function Tree({ agents, onOrganize }: { agents: Agent[]; onOrganize: (a: Agent) => void }) {
  const inIn = tree(agents)
  if (!inIn.length) return null
  return (
    <ul className="org-arvore">
      {inIn.map((n) => (
        <Branch key={n.agente.id} node={n} onOrganize={onOrganize} root />
      ))}
    </ul>
  )
}

function Branch({
  node,
  onOrganize,
  root = false,
}: {
  node: Node
  onOrganize: (a: Agent) => void
  root?: boolean
}) {
  return (
    <li>
      <AgentCard agent={node.agente} onOrganize={onOrganize} showBoss={root} />
      {node.filhos.length > 0 && (
        <ul className="org-arvore">
          {node.filhos.map((f) => (
            <Branch key={f.agente.id} node={f} onOrganize={onOrganize} />
          ))}
        </ul>
      )}
    </li>
  )
}

function AgentCard({
  agent: a,
  onOrganize,
  showBoss,
}: {
  agent: Agent
  onOrganize: (a: Agent) => void
  showBoss: boolean
}) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws) as string
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const situations = useSituations()
  const target = useTarget(
    (x) => x.id !== a.id,
    (x) => {
      if (!panel) return
      if (x.tipo === 'setor') {
        const s = panel.setores.find((y) => y.id === x.id)
        if (s) supervisor(ws, s, a, t)
        return
      }
      const agentEntry = panel.agentes.find((y) => y.id === x.id)
      if (!agentEntry || agentEntry.respondeA === a.id) return
      if (!manage(panel, eu, agentEntry))
        return noticesNotify(t('team.org.onlyOwner', { name: agentEntry.nome }), { erro: true })
      if (createCycle(agentEntry.id, a.id, panel.agentes))
        return noticesNotify(t('team.org.cycle', { a: a.nome, b: agentEntry.nome }), { erro: true })
      changeInBatch([agentEntry], { respondeA: a.id }, (n) => t('team.org.answersNow', { n, name: a.nome }))
    },
  )
  if (!panel) return null
  const boss = panel.agentes.find((x) => x.id === a.respondeA)
  const situation = situations.de(a)
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: drag and drop; by keyboard, the Organize button does the same
    <div
      className={`org-no org-agente ${target.sobre ? 'alvo-drop' : ''} ${a.pausado ? 'pausado' : ''}`}
      draggable
      onDragStart={(e) => {
        setDrag(e, { tipo: 'agente', id: a.id })
        e.dataTransfer.effectAllowed = 'move'
      }}
      {...target.props}
    >
      <button type="button" className="org-agente-abre" onClick={() => go(`/w/${ws}/a/${a.id}`)}>
        <Broto
          color={a.cor}
          agentId={a.id}
          expression={a.expressao}
          state={a.pausado ? 'sleeping' : a.estado}
          size={28}
        />
        <span className="org-textos">
          <strong>{a.nome}</strong>
          <span>
            {a.funcao || t('team.common.defaultRole')}
            {a.estado === 'sleeping' || a.pausado
              ? `, ${t(a.pausado ? 'team.status.paused' : 'team.status.sleeping').toLowerCase()}`
              : ''}
          </span>
          {boss && showBoss && (
            <span className="org-responde">{t('team.org.answersTo', { name: boss.nome })}</span>
          )}
        </span>
      </button>
      {situation.tom !== 'quieto' && (
        <span
          role="img"
          aria-label={t(situation.chave, { title: situation.titulo ?? '' })}
          className={`tm-ponto ${situation.tom}`}
        />
      )}
      <button
        type="button"
        className="botao-icone org-organiza"
        aria-label={t('team.org.handleLabel', { name: a.nome })}
        data-dica={t('team.org.handleTip')}
        onClick={() => onOrganize(a)}
      >
        <Icon name="alca" size={14} />
      </button>
    </div>
  )
}

async function supervisor(ws: string, s: Department, a: Agent, t: ReturnType<typeof useT>['t']) {
  const before = s.supervisorId
  try {
    await api.mudaSetor(ws, s.id, { supervisorId: a.id })
    noticesNotify(t('team.org.supervised', { department: s.nome, name: a.nome }), {
      desfazer: () => api.mudaSetor(ws, s.id, { supervisorId: before }).then(() => {}),
    })
  } catch (e) {
    notifyError(e)
  }
}

export function ByDepartment({ onOrganize }: { onOrganize: (a: Agent) => void }) {
  const panel = useAppState((e) => e.painel)
  if (!panel) return null
  const without = panel.agentes.filter((a) => !panel.setores.some((s) => s.id === a.setorId))
  return (
    <div className="org-colunas">
      {panel.setores.map((s) => (
        <DepartmentColumn
          key={s.id}
          department={s}
          agents={panel.agentes.filter((a) => a.setorId === s.id)}
          onOrganize={onOrganize}
        />
      ))}
      <DepartmentColumn department={null} agents={without} onOrganize={onOrganize} />
    </div>
  )
}

function DepartmentColumn({
  department: s,
  agents,
  onOrganize,
}: {
  department: Department | null
  agents: Agent[]
  onOrganize: (a: Agent) => void
}) {
  const { t, plural } = useT()
  const panel = useAppState((e) => e.painel)
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const target = useTarget(
    (a) => a.tipo === 'agente',
    (a) => {
      const agentEntry = panel?.agentes.find((x) => x.id === a.id)
      if (!agentEntry || !panel || agentEntry.setorId === (s?.id ?? null)) return
      if (!manage(panel, eu, agentEntry))
        return noticesNotify(t('team.org.onlyOwnerDepartment', { name: agentEntry.nome }), { erro: true })
      changeInBatch([agentEntry], { setorId: s?.id ?? null }, (n) =>
        s ? t('team.org.wentTo', { n, department: s.nome }) : t('team.org.noDepartment', { n }),
      )
    },
  )
  if (!panel) return null
  const nome = (id: string | null) => panel.membros.find((m) => m.id === id)?.nome
  const response = [nome(s?.responsavelId ?? null), nome(s?.substitutoId ?? null)].filter(Boolean)
  const sup = panel.agentes.find((a) => a.id === s?.supervisorId)
  const mode = s ? modeOf(s.autonomia) : null
  const line = [
    response.length
      ? t('team.org.ownerLine', { name: response.join(', ') })
      : s
        ? t('team.org.noOwner').replace(' · ', '')
        : '',
    sup ? t('team.org.supervisor', { name: sup.nome }) : '',
    mode ? t('team.org.autonomyLine', { mode: modeName(mode).toLowerCase() }) : '',
  ].filter(Boolean)
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: drag and drop; by keyboard, the Sectors page does the same
    <div
      className={`org-coluna org-setor ${target.sobre ? 'alvo-drop' : ''}`}
      draggable={!!s}
      onDragStart={(e) => {
        if (!s || e.target !== e.currentTarget) return
        setDrag(e, { tipo: 'setor', id: s.id })
      }}
      {...target.props}
    >
      <div className="org-setor-topo">
        <span className="org-setor-nome">
          <i
            style={s ? ({ background: agentColor[s.cor as keyof typeof agentColor] } as never) : undefined}
          />
          <strong>{s?.nome ?? t('team.org.noDepartmentName')}</strong>
          <small>{plural('team.count.agents', agents.length)}</small>
        </span>
        <small>{s ? line.join(' · ') : t('team.org.dragToDepartment')}</small>
      </div>
      <div className="org-galhos">
        {agents.length ? (
          <Tree agents={agents} onOrganize={onOrganize} />
        ) : (
          <p className="org-vazio">{s ? t('team.org.dragHere') : t('team.org.allHaveDepartment')}</p>
        )}
      </div>
    </div>
  )
}
