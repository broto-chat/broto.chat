import { canWorkOnTask, type Task, type TaskState } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { myContext } from '../../common/team'
import { useEvent } from '../../hooks/event'
import { Broto } from '../../primitives/Broto'
import { Interruptor, initial, when } from '../../primitives/base'
import { Choice, DateChoice } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import { Menu } from '../../primitives/Menu'
import { agentOptions } from '../../primitives/options'
import { Proofs } from './Proofs'
import { COLUMNS } from './Tasks'
import { inputDay } from './taskDeadline'

export function TaskDetail({
  task: tf,
  onChange,
  onDelete,
  onClose,
}: {
  task: Task
  onChange: (d: Partial<Task>) => Promise<unknown>
  onDelete: () => Promise<void>
  onClose: () => void
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const members = useAppState((e) => e.painel?.membros) ?? []
  const eu = useAppState((e) => e.conta?.pessoa?.id)
  const [comment, setComment] = useState('')
  const [description, setDescription] = useState<string | null>(null)
  const [refusal, setRefusal] = useState('')
  const panel = useAppState((e) => e.painel)
  useEvent('janela', 'keydown', (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.balao')) onClose()
  })
  const owner = agents.find((a) => a.id === tf.agenteId)
  const may = !!panel && !!eu && canWorkOnTask(eu, owner ?? null, myContext(panel, eu))
  const attempt = async (action: () => Promise<unknown>) => {
    setRefusal('')
    try {
      await action()
      return true
    } catch (x) {
      setRefusal((x as Error).message)
      return false
    }
  }
  const done = tf.plano.filter((i) => i.feito).length
  const current = tf.estado === 'doing' ? tf.plano.find((i) => !i.feito)?.id : null
  const record = tf.progresso.at(-1)
  const author = (c: Task['comentarios'][number]) => {
    if (c.autorTipo === 'agent') return agents.find((a) => a.id === c.autorId)?.nome ?? t('work.task.agent')
    if (c.autorId === eu) return t('work.task.you')
    return members.find((m) => m.id === c.autorId)?.nome ?? t('work.task.someone')
  }
  return (
    <aside className="tarefa-painel" aria-label={t('work.task.detailLabel', { n: tf.numero })}>
      <header>
        <div>
          <span className="tarefa-etapa">
            #{tf.numero} ·
            <fieldset className="tarefa-trava" disabled={!may}>
              <Choice<TaskState>
                label={t('work.task.stage')}
                size="p"
                variant="fantasma"
                value={tf.estado}
                options={COLUMNS.map(([k, n]) => ({ valor: k, rotulo: t(n) }))}
                onChange={(v) => attempt(() => onChange({ estado: v }))}
              />
            </fieldset>
          </span>
          <button type="button" className="secoes-icone" aria-label={t('work.task.close')} onClick={onClose}>
            <Icon name="x" size={17} />
          </button>
        </div>
        <h2>{tf.titulo}</h2>
      </header>
      <div className="tarefa-corpo">
        {(!may || refusal) && (
          <p className={refusal ? 'erro-texto' : 'discreto pequeno'} role="status">
            {refusal || t('work.task.noAccess')}
          </p>
        )}
        <fieldset className="tarefa-trava" disabled={!may}>
          {!may && !tf.descricao ? null : description === null ? (
            <button type="button" className="tarefa-texto" onClick={() => setDescription(tf.descricao)}>
              {tf.descricao || <span>{t('work.task.addDetails')}</span>}
            </button>
          ) : (
            <form
              className="tarefa-texto-edita"
              onSubmit={async (e) => {
                e.preventDefault()
                if (await attempt(() => onChange({ descricao: description }))) setDescription(null)
              }}
            >
              <textarea
                autoFocus
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                aria-label={t('work.task.detailsLabel')}
              />
              <div>
                <button type="submit" className="secoes-botao principal mini">
                  {t('work.task.save')}
                </button>
                <button type="button" className="secoes-botao liso mini" onClick={() => setDescription(null)}>
                  {t('work.task.cancel')}
                </button>
              </div>
            </form>
          )}
          <div className="tarefa-campos-grade">
            <div>
              <span>{t('work.task.agent')}</span>
              <Choice
                label={t('work.task.agent')}
                size="p"
                full
                value={tf.agenteId ?? ''}
                options={agentOptions(agents, [{ valor: '', rotulo: t('work.task.noAgent') }])}
                onChange={(v) => attempt(() => onChange({ agenteId: v || null }))}
              />
            </div>
            <div>
              <span>{t('work.task.deadline')}</span>
              <DateChoice
                label={t('work.task.deadline')}
                empty={t('work.task.noDeadline')}
                size="p"
                value={inputDay(tf.prazo)}
                onChange={(v) =>
                  attempt(() => onChange({ prazo: v ? new Date(`${v}T00:00:00`).getTime() : null }))
                }
              />
            </div>
            <div>
              <span>{t('work.task.priority')}</span>
              <Choice<Task['prioridade']>
                label={t('work.task.priority')}
                size="p"
                full
                value={tf.prioridade}
                options={[
                  { valor: 'high', rotulo: t('work.task.high') },
                  { valor: 'normal', rotulo: t('work.task.normal') },
                  { valor: 'low', rotulo: t('work.task.low') },
                ]}
                onChange={(v) => attempt(() => onChange({ prioridade: v }))}
              />
            </div>
          </div>
        </fieldset>
        {tf.plano.length > 0 && (
          <section className="tarefa-planejado">
            <div className="tarefa-planejado-topo">
              <h3>{owner ? t('work.task.planOf', { name: owner.nome }) : t('work.task.plan')}</h3>
              <span>{t('work.task.planCount', { done, total: tf.plano.length })}</span>
              <span className="tarefa-sozinho">{t('work.task.keepsGoing')}</span>
              <fieldset className="tarefa-trava" disabled={!may}>
                <Interruptor
                  label={t('work.task.keepGoing')}
                  enabled={tf.continuar}
                  onChange={(v) => attempt(() => onChange({ continuar: v }))}
                />
              </fieldset>
            </div>
            <span className="tarefa-barra cheia" aria-hidden="true">
              <span style={{ width: `${(done / tf.plano.length) * 100}%` }} />
            </span>
            <ol>
              {tf.plano.map((i) => (
                <li key={i.id} className={i.feito ? 'feito' : i.id === current ? 'agora' : ''}>
                  <span
                    className="tarefa-marca"
                    role="img"
                    aria-label={t(
                      i.feito
                        ? 'work.task.stepDone'
                        : i.id === current
                          ? 'work.task.stepNow'
                          : 'work.task.stepTodo',
                    )}
                  >
                    {i.feito && <Icon name="ok" size={10} />}
                  </span>
                  <span>
                    {i.texto}
                    {i.verificacao && <small>{i.verificacao}</small>}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}
        {record && (
          <section className="tarefa-bloco">
            <h3>{t('work.task.lastRecordTitle', { when: when(record.em) })}</h3>
            <p>{record.texto}</p>
          </section>
        )}
        {(tf.provas.length > 0 || tf.estado === 'review') && (
          <section className="tarefa-bloco">
            <h3>
              {t('work.task.proofs')}
              {tf.provas.length ? ` · ${tf.provas.length}` : ''}
            </h3>
            <Proofs ws={ws} proofs={tf.provas} />
          </section>
        )}
        <section className="tarefa-bloco">
          {tf.comentarios.length > 0 && (
            <>
              <h3>{t('work.task.comments', { n: tf.comentarios.length })}</h3>
              <ul>
                {tf.comentarios.map((c) => (
                  <li key={c.id}>
                    <span className="tarefa-avatar" aria-hidden="true">
                      {initial(
                        (c.autorTipo === 'agent' ? agents : members).find((x) => x.id === c.autorId)?.nome ??
                          author(c),
                      )}
                    </span>
                    <div>
                      <span>
                        <strong>{author(c)}</strong> · {when(c.em)}
                      </span>
                      <p>{c.texto}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
          {may && (
            <form
              className="tarefa-comenta"
              onSubmit={async (e) => {
                e.preventDefault()
                if (!comment.trim()) return
                if (await attempt(() => api.comentaTarefa(ws, tf.id, comment.trim()))) setComment('')
              }}
            >
              <input
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={t('work.task.commentPlaceholder')}
                aria-label={t('work.task.commentLabel')}
              />
              <button type="submit" className="secoes-botao">
                {t('work.task.send')}
              </button>
            </form>
          )}
        </section>
      </div>
      {(tf.conversaId || may) && (
        <footer>
          {tf.conversaId && (
            <button type="button" className="secoes-botao" onClick={() => go(`/w/${ws}/c/${tf.conversaId}`)}>
              <Icon name="conversa" size={15} />
              {t('work.task.openConversation')}
            </button>
          )}
          {may && tf.estado === 'todo' && owner && (
            <button
              type="button"
              className="secoes-botao"
              onClick={() => attempt(() => api.comecaTarefa(ws, tf.id))}
            >
              <Broto color={owner.cor} agentId={owner.id} expression={owner.expressao} size={18} />
              {t('work.task.start')}
            </button>
          )}
          {may && (
            <Menu
              label={t('work.task.more')}
              className="tarefa-mais"
              items={[
                ...(tf.estado === 'done'
                  ? [
                      {
                        rotulo: t('work.task.archive'),
                        icone: 'arquivo',
                        faz: () => attempt(() => onChange({ arquivada: true })),
                      },
                    ]
                  : []),
                { rotulo: t('work.task.delete'), icone: 'lixo', perigo: true, faz: () => attempt(onDelete) },
              ]}
            />
          )}
        </footer>
      )}
    </aside>
  )
}
