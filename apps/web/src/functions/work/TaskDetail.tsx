import type { Task, TaskState } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { go } from '../../client/route'
import { useEstado } from '../../client/store'
import { useT } from '../../common/i18n'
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
  tarefa: tf,
  muda,
  apaga,
  fecha,
}: {
  tarefa: Task
  muda: (d: Partial<Task>) => Promise<unknown>
  apaga: () => Promise<void>
  fecha: () => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agents = useEstado((e) => e.painel?.agentes) ?? []
  const members = useEstado((e) => e.painel?.membros) ?? []
  const eu = useEstado((e) => e.conta?.pessoa?.id)
  const [comment, setComment] = useState('')
  const [description, setDescription] = useState<string | null>(null)
  useEvent('janela', 'keydown', (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.balao')) fecha()
  })
  const owner = agents.find((a) => a.id === tf.agenteId)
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
            <Choice<TaskState>
              rotulo={t('work.task.stage')}
              tamanho="p"
              variante="fantasma"
              valor={tf.estado}
              opcoes={COLUMNS.map(([k, n]) => ({ valor: k, rotulo: t(n) }))}
              muda={(v) => muda({ estado: v })}
            />
          </span>
          <button type="button" className="secoes-icone" aria-label={t('work.task.close')} onClick={fecha}>
            <Icon nome="x" tamanho={17} />
          </button>
        </div>
        <h2>{tf.titulo}</h2>
      </header>
      <div className="tarefa-corpo">
        {description === null ? (
          <button type="button" className="tarefa-texto" onClick={() => setDescription(tf.descricao)}>
            {tf.descricao || <span>{t('work.task.addDetails')}</span>}
          </button>
        ) : (
          <form
            className="tarefa-texto-edita"
            onSubmit={async (e) => {
              e.preventDefault()
              await muda({ descricao: description })
              setDescription(null)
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
              rotulo={t('work.task.agent')}
              tamanho="p"
              cheia
              valor={tf.agenteId ?? ''}
              opcoes={agentOptions(agents, [{ valor: '', rotulo: t('work.task.noAgent') }])}
              muda={(v) => muda({ agenteId: v || null })}
            />
          </div>
          <div>
            <span>{t('work.task.deadline')}</span>
            <DateChoice
              rotulo={t('work.task.deadline')}
              vazio={t('work.task.noDeadline')}
              tamanho="p"
              valor={inputDay(tf.prazo)}
              muda={(v) => muda({ prazo: v ? new Date(`${v}T00:00:00`).getTime() : null })}
            />
          </div>
          <div>
            <span>{t('work.task.priority')}</span>
            <Choice<Task['prioridade']>
              rotulo={t('work.task.priority')}
              tamanho="p"
              cheia
              valor={tf.prioridade}
              opcoes={[
                { valor: 'high', rotulo: t('work.task.high') },
                { valor: 'normal', rotulo: t('work.task.normal') },
                { valor: 'low', rotulo: t('work.task.low') },
              ]}
              muda={(v) => muda({ prioridade: v })}
            />
          </div>
        </div>
        {tf.plano.length > 0 && (
          <section className="tarefa-planejado">
            <div className="tarefa-planejado-topo">
              <h3>{owner ? t('work.task.planOf', { name: owner.nome }) : t('work.task.plan')}</h3>
              <span>{t('work.task.planCount', { done: done, total: tf.plano.length })}</span>
              <span className="tarefa-sozinho">{t('work.task.keepsGoing')}</span>
              <Interruptor
                rotulo={t('work.task.keepGoing')}
                ligado={tf.continuar}
                muda={(v) => muda({ continuar: v })}
              />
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
                    {i.feito && <Icon nome="ok" tamanho={10} />}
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
            <Proofs ws={ws} provas={tf.provas} />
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
          <form
            className="tarefa-comenta"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!comment.trim()) return
              await api.comentaTarefa(ws, tf.id, comment.trim())
              setComment('')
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
        </section>
      </div>
      <footer>
        {tf.conversaId && (
          <button type="button" className="secoes-botao" onClick={() => go(`/w/${ws}/c/${tf.conversaId}`)}>
            <Icon nome="conversa" tamanho={15} />
            {t('work.task.openConversation')}
          </button>
        )}
        {tf.estado === 'todo' && owner && (
          <button type="button" className="secoes-botao" onClick={() => api.comecaTarefa(ws, tf.id)}>
            <Broto cor={owner.cor} agenteId={owner.id} expressao={owner.expressao} tamanho={18} />
            {t('work.task.start')}
          </button>
        )}
        <Menu
          rotulo={t('work.task.more')}
          className="tarefa-mais"
          itens={[
            ...(tf.estado === 'done'
              ? [
                  {
                    rotulo: t('work.task.archive'),
                    icone: 'arquivo' as const,
                    faz: () => muda({ arquivada: true }),
                  },
                ]
              : []),
            { rotulo: t('work.task.delete'), icone: 'lixo', perigo: true, faz: () => apaga() },
          ]}
        />
      </footer>
    </aside>
  )
}
