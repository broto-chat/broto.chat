import type { Task, TaskState } from '@broto/types'
import { type FormEvent, useState } from 'react'
import { api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { useAvisos } from '../../ganchos/avisos'
import { useCarrega } from '../../ganchos/carga'
import { usePreferencia } from '../../ganchos/preferencia'
import { Broto } from '../../primitivas/Broto'
import { quando } from '../../primitivas/base'
import { Escolha } from '../../primitivas/Escolha'
import { Icone } from '../../primitivas/Icone'
import { opcoesAgentes } from '../../primitivas/opcoes'
import { AcoesDaPagina } from '../../primitivas/Pagina'
import { DetalheTarefa } from './DetalheTarefa'
import { textoPrazo } from './prazoDaTarefa'

export const COLUNAS: [TaskState, Chave][] = [
  ['todo', 'work.column.todo'],
  ['doing', 'work.column.doing'],
  ['review', 'work.column.review'],
  ['done', 'work.column.done'],
]

const PESO: Record<Task['prioridade'], number> = { high: 0, normal: 1, low: 2 }

export function Tarefas() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [tarefas, setTarefas] = useState<Task[]>([])
  const [compondo, setCompondo] = useState(false)
  const [filtro, setFiltro] = useState('')
  const [aberta, setAberta] = useState<string | null>(null)
  const [feitoAberto, setFeitoAberto] = usePreferencia('quadro-feito-aberto', false)
  const [arrastando, setArrastando] = useState<string | null>(null)
  const [sobre, setSobre] = useState<TaskState | null>(null)
  useCarrega(
    () =>
      api
        .tarefas(ws)
        .then(setTarefas)
        .catch(() => {}),
    [ws],
  )
  useAvisos((a) => {
    if (a.tipo === 'tarefa')
      setTarefas((l) =>
        l.some((x) => x.id === a.tarefa.id)
          ? l.map((x) => (x.id === a.tarefa.id ? a.tarefa : x))
          : [a.tarefa, ...l],
      )
  })
  const muda = (tf: Task, d: Partial<Task>) => {
    setTarefas((l) => l.map((x) => (x.id === tf.id ? { ...x, ...d } : x)))
    return api.mudaTarefa(ws, tf.id, d)
  }
  const apaga = async (tf: Task) => {
    await api.apagaTarefa(ws, tf.id)
    setTarefas((l) => l.filter((x) => x.id !== tf.id))
  }
  const visiveis = tarefas.filter(
    (tf) => !tf.arquivada && (!filtro || (filtro === 'sem' ? !tf.agenteId : tf.agenteId === filtro)),
  )
  const arquivadas = tarefas.filter((tf) => tf.arquivada).length
  const escolhida = tarefas.find((tf) => tf.id === aberta && !tf.arquivada)

  const solta = (estado: TaskState) => ({
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault()
      if (sobre !== estado) setSobre(estado)
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) setSobre(null)
    },
    onDrop: (e: React.DragEvent) => {
      const id = e.dataTransfer.getData('text/plain')
      const tf = tarefas.find((x) => x.id === id)
      if (tf && tf.estado !== estado) muda(tf, { estado })
      setSobre(null)
      setArrastando(null)
    },
  })

  const cartao = (tf: Task) => {
    const a = agentes.find((x) => x.id === tf.agenteId)
    const prazo = tf.prazo && tf.estado !== 'done' ? textoPrazo(tf.prazo) : null
    const feitos = tf.plano.filter((i) => i.feito).length
    const planoVisivel = tf.plano.length > 0 && tf.estado === 'doing'
    const temRodape =
      prazo || tf.prioridade === 'high' || tf.comentarios.length > 0 || tf.provas.length > 0 || planoVisivel
    return (
      <article
        key={tf.id}
        className={`tarefa-cartao prioridade-${tf.prioridade} ${arrastando === tf.id ? 'arrastando' : ''} ${aberta === tf.id ? 'aberta' : ''}`}
        draggable
        title={t('work.task.dragToMove')}
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', tf.id)
          e.dataTransfer.effectAllowed = 'move'
          setArrastando(tf.id)
        }}
        onDragEnd={() => {
          setArrastando(null)
          setSobre(null)
        }}
      >
        <h3>
          <button
            type="button"
            className="tarefa-abre"
            aria-expanded={aberta === tf.id}
            onClick={() => setAberta(aberta === tf.id ? null : tf.id)}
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
        {temRodape && (
          <div className="tarefa-meta">
            {planoVisivel && (
              <span className="tarefa-passos">
                <span className="tarefa-barra" aria-hidden="true">
                  <span style={{ width: `${(feitos / tf.plano.length) * 100}%` }} />
                </span>
                {t('work.task.planShort', { done: feitos, total: tf.plano.length })}
              </span>
            )}
            {prazo && (
              <span className={`tarefa-prazo ${prazo.papel === 'erro' ? 'atrasada' : ''}`}>
                <Icone nome="calendario" tamanho={13} />
                {prazo.texto}
              </span>
            )}
            {tf.prioridade === 'high' && (
              <span className="tarefa-alta" title={t('work.task.highPriority')}>
                <Icone nome="bandeira" tamanho={13} />
                {t('work.task.highShort')}
              </span>
            )}
            {tf.comentarios.length > 0 && (
              <span title={t('work.task.comments', { n: tf.comentarios.length })}>
                <Icone nome="conversa" tamanho={13} />
                {tf.comentarios.length}
              </span>
            )}
            {tf.provas.length > 0 && (
              <span>
                <Icone nome="arquivo" tamanho={13} />
                {tf.provas.length === 1
                  ? t('work.task.proofsCount.one')
                  : t('work.task.proofsCount.other', { n: tf.provas.length })}
              </span>
            )}
            {tf.estado === 'review' && <span>{quando(tf.atualizadoEm)}</span>}
          </div>
        )}
      </article>
    )
  }

  return (
    <div className={`tarefas ${escolhida ? 'com-detalhe' : ''}`}>
      <AcoesDaPagina>
        <button type="button" className="secoes-botao principal" onClick={() => setCompondo(true)}>
          <Icone nome="mais" tamanho={15} />
          {t('work.task.newButton')}
        </button>
      </AcoesDaPagina>
      <div className="tarefas-quadro-lado">
        <div className="tarefas-filtro">
          <Escolha
            rotulo={t('work.task.showTasksOf')}
            tamanho="p"
            valor={filtro}
            opcoes={opcoesAgentes(agentes, [
              { valor: '', rotulo: t('work.task.allAgents') },
              { valor: 'sem', rotulo: t('work.task.noAgent') },
            ])}
            muda={setFiltro}
          />
          {arquivadas > 0 && (
            <span className="tarefas-arquivadas">
              {arquivadas === 1
                ? t('work.task.archived.one', { n: arquivadas })
                : t('work.task.archived.other', { n: arquivadas })}
            </span>
          )}
        </div>
        <div className="tarefas-quadro">
          {COLUNAS.map(([estado, chaveNome]) => {
            const nome = t(chaveNome)
            const doEstado = visiveis
              .filter((tf) => tf.estado === estado)
              .sort(
                (x, y) =>
                  PESO[x.prioridade] - PESO[y.prioridade] ||
                  (x.prazo ?? Number.MAX_SAFE_INTEGER) - (y.prazo ?? Number.MAX_SAFE_INTEGER) ||
                  y.numero - x.numero,
              )
            const classe = sobre === estado && arrastando ? 'sobre' : ''
            if (estado === 'done' && !feitoAberto)
              return (
                <button
                  key={estado}
                  type="button"
                  className={`tarefas-feito ${classe}`}
                  aria-expanded={false}
                  aria-label={t('work.task.openDone', { n: doEstado.length })}
                  onClick={() => setFeitoAberto(true)}
                  {...solta(estado)}
                >
                  <Icone nome="esquerda" tamanho={15} />
                  <span className="tarefas-feito-nome">{nome}</span>
                  <span className="tarefas-conta">{doEstado.length}</span>
                </button>
              )
            return (
              <section
                key={estado}
                className={`tarefas-coluna ${classe}`}
                aria-label={nome}
                {...solta(estado)}
              >
                <header>
                  <span className={`tarefas-ponto ${estado}`} aria-hidden="true" />
                  <h2>{nome}</h2>
                  <span className="tarefas-conta">{doEstado.length}</span>
                  {estado === 'done' && (
                    <span className="tarefas-coluna-acoes">
                      {doEstado.length > 0 && (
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
                        onClick={() => setFeitoAberto(false)}
                      >
                        <Icone nome="direita" tamanho={14} />
                      </button>
                    </span>
                  )}
                </header>
                {doEstado.map(cartao)}
                {doEstado.length === 0 && !(estado === 'todo' && compondo) && (
                  <p className="tarefas-vazia">{t('work.task.dragHere')}</p>
                )}
                {estado === 'todo' &&
                  (compondo ? (
                    <NovaTarefa fecha={() => setCompondo(false)} />
                  ) : (
                    <button type="button" className="tarefas-adiciona" onClick={() => setCompondo(true)}>
                      <Icone nome="mais" tamanho={14} />
                      {t('work.task.add')}
                    </button>
                  ))}
              </section>
            )
          })}
        </div>
      </div>
      {escolhida && (
        <DetalheTarefa
          key={escolhida.id}
          tarefa={escolhida}
          muda={(d) => muda(escolhida, d)}
          apaga={() => apaga(escolhida)}
          fecha={() => setAberta(null)}
        />
      )}
    </div>
  )
}

function NovaTarefa({ fecha }: { fecha: () => void }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [titulo, setTitulo] = useState('')
  const [agenteId, setAgenteId] = useState('')
  const cria = async (e: FormEvent) => {
    e.preventDefault()
    if (!titulo.trim()) return
    await api.criaTarefa(ws, { titulo, agenteId: agenteId || null })
    setTitulo('')
    fecha()
  }
  return (
    <form className="tarefas-nova" onSubmit={cria} onKeyDown={(e) => e.key === 'Escape' && fecha()}>
      <input
        autoFocus
        value={titulo}
        onChange={(e) => setTitulo(e.target.value)}
        placeholder={t('work.task.new')}
        aria-label={t('work.task.titleLabel')}
      />
      <Escolha
        rotulo={t('work.task.forWhom')}
        tamanho="p"
        cheia
        valor={agenteId}
        opcoes={opcoesAgentes(agentes, [{ valor: '', rotulo: t('work.task.noAgent') }])}
        muda={setAgenteId}
      />
      <div>
        <button type="submit" className="secoes-botao principal mini" disabled={!titulo.trim()}>
          {t('work.task.create')}
        </button>
        <button type="button" className="secoes-botao liso mini" onClick={fecha}>
          {t('work.task.cancel')}
        </button>
      </div>
    </form>
  )
}
