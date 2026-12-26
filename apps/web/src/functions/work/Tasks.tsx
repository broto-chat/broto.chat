import { canWorkOnTask, type Task, type TaskState } from '@broto/types'
import { type FormEvent, useState } from 'react'
import { api } from '../../client/api'
import { useAppState } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { myContext } from '../../common/team'
import { useFetched } from '../../hooks/fetched'
import { useNotices } from '../../hooks/notices'
import { usePreference } from '../../hooks/preference'
import { Broto } from '../../primitives/Broto'
import { when } from '../../primitives/base'
import { Choice } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import { agentOptions } from '../../primitives/options'
import { PageActions } from '../../primitives/Page'
import { Failure, Skeleton } from '../../primitives/States'
import { TaskDetail } from './TaskDetail'
import { deadlineText } from './taskDeadline'

export const COLUMNS: [TaskState, Key][] = [
  ['todo', 'work.column.todo'],
  ['doing', 'work.column.doing'],
  ['review', 'work.column.review'],
  ['done', 'work.column.done'],
]

const WEIGHT: Record<Task['prioridade'], number> = { high: 0, normal: 1, low: 2 }

export function Tasks() {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const [compondo, setCompondo] = useState(false)
  const [filter, setFilter] = useState('')
  const [openItem, setOpenItem] = useState<string | null>(null)
  const [doneOpen, setDoneOpen] = usePreference('quadro-feito-aberto', false)
  const [dragging, setDragging] = useState<string | null>(null)
  const [about, setAbout] = useState<TaskState | null>(null)
  const panel = useAppState((e) => e.painel)
  const me = useAppState((e) => e.conta?.pessoa?.id)
  const mayCreate = !!panel?.permissoes.includes('rotinas.criar')
  const mayWorkOn = (tf: Task) =>
    !!panel &&
    !!me &&
    canWorkOnTask(me, agents.find((a) => a.id === tf.agenteId) ?? null, myContext(panel, me))
  const board = useFetched(() => api.tarefas(ws), [ws])
  const tasks = board.data ?? []
  const setTasks = (next: (l: Task[]) => Task[]) => board.change(next)
  useNotices((a) => {
    if (a.tipo === 'tarefa')
      setTasks((l) =>
        l.some((x) => x.id === a.tarefa.id)
          ? l.map((x) => (x.id === a.tarefa.id ? a.tarefa : x))
          : [a.tarefa, ...l],
      )
  })
  const change = (tf: Task, d: Partial<Task>) => {
    setTasks((l) => l.map((x) => (x.id === tf.id ? { ...x, ...d } : x)))
    return api.mudaTarefa(ws, tf.id, d)
  }
  const remove = async (tf: Task) => {
    await api.apagaTarefa(ws, tf.id)
    setTasks((l) => l.filter((x) => x.id !== tf.id))
  }
  const visible = tasks.filter(
    (tf) => !tf.arquivada && (!filter || (filter === 'sem' ? !tf.agenteId : tf.agenteId === filter)),
  )
  const archived = tasks.filter((tf) => tf.arquivada).length
  const escolhida = tasks.find((tf) => tf.id === openItem && !tf.arquivada)

  const drop = (state: TaskState) => ({
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault()
      if (about !== state) setAbout(state)
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) setAbout(null)
    },
    onDrop: (e: React.DragEvent) => {
      const id = e.dataTransfer.getData('text/plain')
      const tf = tasks.find((x) => x.id === id)
      if (tf && tf.estado !== state && mayWorkOn(tf)) change(tf, { estado: state })
      setAbout(null)
      setDragging(null)
    },
  })

  const card = (tf: Task) => {
    const a = agents.find((x) => x.id === tf.agenteId)
    const deadline = tf.prazo && tf.estado !== 'done' ? deadlineText(tf.prazo) : null
    const done = tf.plano.filter((i) => i.feito).length
    const visiblePlan = tf.plano.length > 0 && tf.estado === 'doing'
    const hasFooter =
      deadline || tf.prioridade === 'high' || tf.comentarios.length > 0 || tf.provas.length > 0 || visiblePlan
    return (
      <article
        key={tf.id}
        className={`tarefa-cartao prioridade-${tf.prioridade} ${dragging === tf.id ? 'arrastando' : ''} ${openItem === tf.id ? 'aberta' : ''}`}
        draggable={mayWorkOn(tf)}
        title={mayWorkOn(tf) ? t('work.task.dragToMove') : undefined}
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', tf.id)
          e.dataTransfer.effectAllowed = 'move'
          setDragging(tf.id)
        }}
        onDragEnd={() => {
          setDragging(null)
          setAbout(null)
        }}
      >
        <h3>
          <button
            type="button"
            className="tarefa-abre"
            aria-expanded={openItem === tf.id}
            onClick={() => setOpenItem(openItem === tf.id ? null : tf.id)}
          >
            {tf.titulo}
          </button>
        </h3>
        {tf.estado === 'review' && <span className="tarefa-espera">{t('work.task.waitsYou')}</span>}
        <div className="tarefa-quem">
          {a ? (
            <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={20} />
          ) : (
            <span className="tarefa-sem-agente" aria-hidden="true" />
          )}
          <span className="tarefa-nome">{a?.nome ?? t('work.task.noAgent')}</span>
          <span className="tarefa-numero">#{tf.numero}</span>
        </div>
        {hasFooter && (
          <div className="tarefa-meta">
            {visiblePlan && (
              <span className="tarefa-passos">
                <span className="tarefa-barra" aria-hidden="true">
                  <span style={{ width: `${(done / tf.plano.length) * 100}%` }} />
                </span>
                {t('work.task.planShort', { done: done, total: tf.plano.length })}
              </span>
            )}
            {deadline && (
              <span className={`tarefa-prazo ${deadline.papel === 'erro' ? 'atrasada' : ''}`}>
                <Icon nome="calendario" tamanho={13} />
                {deadline.texto}
              </span>
            )}
            {tf.prioridade === 'high' && (
              <span className="tarefa-alta" title={t('work.task.highPriority')}>
                <Icon nome="bandeira" tamanho={13} />
                {t('work.task.highShort')}
              </span>
            )}
            {tf.comentarios.length > 0 && (
              <span title={t('work.task.comments', { n: tf.comentarios.length })}>
                <Icon nome="conversa" tamanho={13} />
                {tf.comentarios.length}
              </span>
            )}
            {tf.provas.length > 0 && (
              <span>
                <Icon nome="arquivo" tamanho={13} />
                {tf.provas.length === 1
                  ? t('work.task.proofsCount.one')
                  : t('work.task.proofsCount.other', { n: tf.provas.length })}
              </span>
            )}
            {tf.estado === 'review' && <span>{when(tf.atualizadoEm)}</span>}
          </div>
        )}
      </article>
    )
  }

  if (!board.data) return board.failed ? <Failure nivel="h3" aoTentar={board.retry} /> : <Skeleton />

  return (
    <div className={`tarefas ${escolhida ? 'com-detalhe' : ''}`}>
      {mayCreate && (
        <PageActions>
          <button type="button" className="secoes-botao principal" onClick={() => setCompondo(true)}>
            <Icon nome="mais" tamanho={15} />
            {t('work.task.newButton')}
          </button>
        </PageActions>
      )}
      <div className="tarefas-quadro-lado">
        <div className="tarefas-filtro">
          <Choice
            rotulo={t('work.task.showTasksOf')}
            tamanho="p"
            valor={filter}
            opcoes={agentOptions(agents, [
              { valor: '', rotulo: t('work.task.allAgents') },
              { valor: 'sem', rotulo: t('work.task.noAgent') },
            ])}
            muda={setFilter}
          />
          {archived > 0 && (
            <span className="tarefas-arquivadas">
              {archived === 1
                ? t('work.task.archived.one', { n: archived })
                : t('work.task.archived.other', { n: archived })}
            </span>
          )}
        </div>
        <div className="tarefas-quadro">
          {COLUMNS.map(([state, nameKey]) => {
            const name = t(nameKey)
            const ofState = visible
              .filter((tf) => tf.estado === state)
              .sort(
                (x, y) =>
                  WEIGHT[x.prioridade] - WEIGHT[y.prioridade] ||
                  (x.prazo ?? Number.MAX_SAFE_INTEGER) - (y.prazo ?? Number.MAX_SAFE_INTEGER) ||
                  y.numero - x.numero,
              )
            const kind = about === state && dragging ? 'sobre' : ''
            if (state === 'done' && !doneOpen)
              return (
                <button
                  key={state}
                  type="button"
                  className={`tarefas-feito ${kind}`}
                  aria-expanded={false}
                  aria-label={t('work.task.openDone', { n: ofState.length })}
                  onClick={() => setDoneOpen(true)}
                  {...drop(state)}
                >
                  <Icon nome="esquerda" tamanho={15} />
                  <span className="tarefas-feito-nome">{name}</span>
                  <span className="tarefas-conta">{ofState.length}</span>
                </button>
              )
            return (
              <section key={state} className={`tarefas-coluna ${kind}`} aria-label={name} {...drop(state)}>
                <header>
                  <span className={`tarefas-ponto ${state}`} aria-hidden="true" />
                  <h2>{name}</h2>
                  <span className="tarefas-conta">{ofState.length}</span>
                  {state === 'done' && (
                    <span className="tarefas-coluna-acoes">
                      {mayCreate && ofState.length > 0 && (
                        <button
                          type="button"
                          className="link-botao pequeno"
                          onClick={() => api.arquivaFeitas(ws)}
                          title={t('work.task.archiveDoneTitle')}
                        >
                          {t('work.task.archive')}
                        </button>
                      )}
                      <button
                        type="button"
                        className="secoes-icone"
                        aria-label={t('work.task.closeDone')}
                        aria-expanded
                        onClick={() => setDoneOpen(false)}
                      >
                        <Icon nome="direita" tamanho={14} />
                      </button>
                    </span>
                  )}
                </header>
                {ofState.map(card)}
                {ofState.length === 0 && !(state === 'todo' && compondo) && (
                  <p className="tarefas-vazia">{t('work.task.dragHere')}</p>
                )}
                {state === 'todo' &&
                  mayCreate &&
                  (compondo ? (
                    <NewTask fecha={() => setCompondo(false)} />
                  ) : (
                    <button type="button" className="tarefas-adiciona" onClick={() => setCompondo(true)}>
                      <Icon nome="mais" tamanho={14} />
                      {t('work.task.add')}
                    </button>
                  ))}
              </section>
            )
          })}
        </div>
      </div>
      {escolhida && (
        <TaskDetail
          key={escolhida.id}
          tarefa={escolhida}
          muda={(d) => change(escolhida, d)}
          apaga={() => remove(escolhida)}
          fecha={() => setOpenItem(null)}
        />
      )}
    </div>
  )
}

function NewTask({ fecha }: { fecha: () => void }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const [title, setTitle] = useState('')
  const [agentId, setAgentId] = useState('')
  const [refusal, setRefusal] = useState('')
  const panel = useAppState((e) => e.painel)
  const me = useAppState((e) => e.conta?.pessoa?.id)
  const usable = agents.filter((a) => !!panel && !!me && canWorkOnTask(me, a, myContext(panel, me)))
  const create = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    setRefusal('')
    try {
      await api.criaTarefa(ws, { titulo: title, agenteId: agentId || null })
    } catch (x) {
      setRefusal((x as Error).message)
      return
    }
    setTitle('')
    fecha()
  }
  return (
    <form className="tarefas-nova" onSubmit={create} onKeyDown={(e) => e.key === 'Escape' && fecha()}>
      <input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={t('work.task.new')}
        aria-label={t('work.task.titleLabel')}
      />
      <Choice
        rotulo={t('work.task.forWhom')}
        tamanho="p"
        cheia
        valor={agentId}
        opcoes={agentOptions(usable, [{ valor: '', rotulo: t('work.task.noAgent') }])}
        muda={setAgentId}
      />
      {refusal && <p className="erro-texto">{refusal}</p>}
      <div>
        <button type="submit" className="secoes-botao principal mini" disabled={!title.trim()}>
          {t('work.task.create')}
        </button>
        <button type="button" className="secoes-botao liso mini" onClick={fecha}>
          {t('work.task.cancel')}
        </button>
      </div>
    </form>
  )
}
