import type { Task, TaskState } from '@broto/types'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { useEvento } from '../../ganchos/evento'
import { Broto } from '../../primitivas/Broto'
import { Interruptor, iniciais, quando } from '../../primitivas/base'
import { DataEscolha, Escolha } from '../../primitivas/Escolha'
import { Icone } from '../../primitivas/Icone'
import { Menu } from '../../primitivas/Menu'
import { opcoesAgentes } from '../../primitivas/opcoes'
import { Provas } from './Provas'
import { diaDoInput } from './prazoDaTarefa'
import { COLUNAS } from './Tarefas'

export function DetalheTarefa({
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
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const membros = useEstado((e) => e.painel?.membros) ?? []
  const eu = useEstado((e) => e.conta?.pessoa?.id)
  const [comentario, setComentario] = useState('')
  const [descricao, setDescricao] = useState<string | null>(null)
  useEvento('janela', 'keydown', (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.balao')) fecha()
  })
  const dono = agentes.find((a) => a.id === tf.agenteId)
  const feitos = tf.plano.filter((i) => i.feito).length
  const atual = tf.estado === 'doing' ? tf.plano.find((i) => !i.feito)?.id : null
  const registro = tf.progresso.at(-1)
  const autor = (c: Task['comentarios'][number]) => {
    if (c.autorTipo === 'agent') return agentes.find((a) => a.id === c.autorId)?.nome ?? t('work.task.agent')
    if (c.autorId === eu) return t('work.task.you')
    return membros.find((m) => m.id === c.autorId)?.nome ?? t('work.task.someone')
  }
  return (
    <aside className="tarefa-painel" aria-label={t('work.task.detailLabel', { n: tf.numero })}>
      <header>
        <div>
          <span className="tarefa-etapa">
            #{tf.numero} ·
            <Escolha<TaskState>
              rotulo={t('work.task.stage')}
              tamanho="p"
              variante="fantasma"
              valor={tf.estado}
              opcoes={COLUNAS.map(([k, n]) => ({ valor: k, rotulo: t(n) }))}
              muda={(v) => muda({ estado: v })}
            />
          </span>
          <button type="button" className="secoes-icone" aria-label={t('work.task.close')} onClick={fecha}>
            <Icone nome="x" tamanho={17} />
          </button>
        </div>
        <h2>{tf.titulo}</h2>
      </header>
      <div className="tarefa-corpo">
        {descricao === null ? (
          <button type="button" className="tarefa-texto" onClick={() => setDescricao(tf.descricao)}>
            {tf.descricao || <span>{t('work.task.addDetails')}</span>}
          </button>
        ) : (
          <form
            className="tarefa-texto-edita"
            onSubmit={async (e) => {
              e.preventDefault()
              await muda({ descricao })
              setDescricao(null)
            }}
          >
            <textarea
              autoFocus
              rows={4}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              aria-label={t('work.task.detailsLabel')}
            />
            <div>
              <button type="submit" className="secoes-botao principal mini">
                {t('work.task.save')}
              </button>
              <button type="button" className="secoes-botao liso mini" onClick={() => setDescricao(null)}>
                {t('work.task.cancel')}
              </button>
            </div>
          </form>
        )}
        <div className="tarefa-campos-grade">
          <div>
            <span>{t('work.task.agent')}</span>
            <Escolha
              rotulo={t('work.task.agent')}
              tamanho="p"
              cheia
              valor={tf.agenteId ?? ''}
              opcoes={opcoesAgentes(agentes, [{ valor: '', rotulo: t('work.task.noAgent') }])}
              muda={(v) => muda({ agenteId: v || null })}
            />
          </div>
          <div>
            <span>{t('work.task.deadline')}</span>
            <DataEscolha
              rotulo={t('work.task.deadline')}
              vazio={t('work.task.noDeadline')}
              tamanho="p"
              valor={diaDoInput(tf.prazo)}
              muda={(v) => muda({ prazo: v ? new Date(`${v}T00:00:00`).getTime() : null })}
            />
          </div>
          <div>
            <span>{t('work.task.priority')}</span>
            <Escolha<Task['prioridade']>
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
              <h3>{dono ? t('work.task.planOf', { name: dono.nome }) : t('work.task.plan')}</h3>
              <span>{t('work.task.planCount', { done: feitos, total: tf.plano.length })}</span>
              <span className="tarefa-sozinho">{t('work.task.keepsGoing')}</span>
              <Interruptor
                rotulo={t('work.task.keepGoing')}
                ligado={tf.continuar}
                muda={(v) => muda({ continuar: v })}
              />
            </div>
            <span className="tarefa-barra cheia" aria-hidden="true">
              <span style={{ width: `${(feitos / tf.plano.length) * 100}%` }} />
            </span>
            <ol>
              {tf.plano.map((i) => (
                <li key={i.id} className={i.feito ? 'feito' : i.id === atual ? 'agora' : ''}>
                  <span
                    className="tarefa-marca"
                    role="img"
                    aria-label={t(
                      i.feito
                        ? 'work.task.stepDone'
                        : i.id === atual
                          ? 'work.task.stepNow'
                          : 'work.task.stepTodo',
                    )}
                  >
                    {i.feito && <Icone nome="ok" tamanho={10} />}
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
        {registro && (
          <section className="tarefa-bloco">
            <h3>{t('work.task.lastRecordTitle', { when: quando(registro.em) })}</h3>
            <p>{registro.texto}</p>
          </section>
        )}
        {(tf.provas.length > 0 || tf.estado === 'review') && (
          <section className="tarefa-bloco">
            <h3>
              {t('work.task.proofs')}
              {tf.provas.length ? ` · ${tf.provas.length}` : ''}
            </h3>
            <Provas ws={ws} provas={tf.provas} />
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
                      {iniciais(
                        (c.autorTipo === 'agent' ? agentes : membros).find((x) => x.id === c.autorId)?.nome ??
                          autor(c),
                      )}
                    </span>
                    <div>
                      <span>
                        <strong>{autor(c)}</strong> · {quando(c.em)}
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
              if (!comentario.trim()) return
              await api.comentaTarefa(ws, tf.id, comentario.trim())
              setComentario('')
            }}
          >
            <input
              value={comentario}
              onChange={(e) => setComentario(e.target.value)}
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
          <button type="button" className="secoes-botao" onClick={() => vai(`/w/${ws}/c/${tf.conversaId}`)}>
            <Icone nome="conversa" tamanho={15} />
            {t('work.task.openConversation')}
          </button>
        )}
        {tf.estado === 'todo' && dono && (
          <button type="button" className="secoes-botao" onClick={() => api.comecaTarefa(ws, tf.id)}>
            <Broto cor={dono.cor} agenteId={dono.id} expressao={dono.expressao} tamanho={18} />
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
