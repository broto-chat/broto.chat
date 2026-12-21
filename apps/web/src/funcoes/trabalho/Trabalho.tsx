import type { EstadoTarefa, Tarefa } from '@broto/tipos'
import { type FormEvent, useState } from 'react'
import { api } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { useAvisos } from '../../ganchos/avisos'
import { useCarrega } from '../../ganchos/carga'
import { Broto } from '../../primitivas/Broto'
import { Botao, Interruptor, quando } from '../../primitivas/base'
import { DataEscolha, Escolha } from '../../primitivas/Escolha'
import { Icone } from '../../primitivas/Icone'
import { opcoesAgentes } from '../../primitivas/opcoes'
import { PaginaComAbas } from '../../primitivas/Pagina'
import { Operacao } from './Operacao'
import { Organizacao } from './Organizacao'
import { Provas } from './Provas'
import { diaDoInput, textoPrazo } from './prazoDaTarefa'
import { Rotinas } from './Rotinas'

const ABAS: [string, Chave][] = [
  ['tarefas', 'work.tab.tasks'],
  ['rotinas', 'work.tab.routines'],
  ['operacao', 'work.tab.operation'],
  ['organizacao', 'work.tab.organization'],
]

export function Trabalho({ aba }: { aba: string }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  return (
    <PaginaComAbas
      titulo={t('work.title')}
      atual={aba}
      ir={(k) => vai(`/w/${ws}/trabalho/${k}`)}
      largura={aba === 'rotinas' ? 'media' : 'larga'}
      abas={ABAS.map(([k, r]) => ({
        chave: k,
        rotulo: t(r),
        icone:
          k === 'tarefas' ? 'trabalho' : k === 'rotinas' ? 'relogio' : k === 'organizacao' ? 'ok' : 'grade',
      }))}
    >
      {aba === 'tarefas' && <Tarefas />}
      {aba === 'rotinas' && <Rotinas />}
      {aba === 'operacao' && <Operacao />}
      {aba === 'organizacao' && <Organizacao />}
    </PaginaComAbas>
  )
}

const COLUNAS: [EstadoTarefa, Chave][] = [
  ['a_fazer', 'work.column.todo'],
  ['fazendo', 'work.column.doing'],
  ['revisao', 'work.column.review'],
  ['feita', 'work.column.done'],
]

const PESO: Record<Tarefa['prioridade'], number> = { alta: 0, normal: 1, baixa: 2 }

function Tarefas() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const membros = useEstado((e) => e.painel?.membros) ?? []
  const [tarefas, setTarefas] = useState<Tarefa[]>([])
  const [titulo, setTitulo] = useState('')
  const [agenteId, setAgenteId] = useState('')
  const [filtro, setFiltro] = useState('')
  const [aberta, setAberta] = useState<string | null>(null)
  const [arrastando, setArrastando] = useState<string | null>(null)
  const [sobre, setSobre] = useState<EstadoTarefa | null>(null)
  const [comentario, setComentario] = useState('')
  const [descricao, setDescricao] = useState<{ id: string; texto: string } | null>(null)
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
  const cria = async (e: FormEvent) => {
    e.preventDefault()
    if (!titulo.trim()) {
      ;(e.currentTarget as HTMLFormElement).querySelector('input')?.focus()
      return
    }
    await api.criaTarefa(ws, { titulo, agenteId: agenteId || null })
    setTitulo('')
  }
  const move = (tf: Tarefa, estado: EstadoTarefa) => {
    setTarefas((l) => l.map((x) => (x.id === tf.id ? { ...x, estado } : x)))
    return api.mudaTarefa(ws, tf.id, { estado })
  }
  const muda = (tf: Tarefa, d: Partial<Tarefa>) => {
    setTarefas((l) => l.map((x) => (x.id === tf.id ? { ...x, ...d } : x)))
    return api.mudaTarefa(ws, tf.id, d)
  }
  const autor = (c: Tarefa['comentarios'][number]) =>
    c.autorTipo === 'agente'
      ? (agentes.find((a) => a.id === c.autorId)?.nome ?? t('work.task.agent'))
      : (membros.find((m) => m.id === c.autorId)?.nome ?? t('work.task.someone'))
  const visiveis = tarefas.filter(
    (tf) => !tf.arquivada && (!filtro || (filtro === 'sem' ? !tf.agenteId : tf.agenteId === filtro)),
  )
  const arquivadas = tarefas.filter((tf) => tf.arquivada).length
  return (
    <section>
      <form className="nova-tarefa" onSubmit={cria}>
        <input
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          placeholder={t('work.task.new')}
          aria-label={t('work.task.titleLabel')}
        />
        <Escolha
          rotulo={t('work.task.forWhom')}
          valor={agenteId}
          opcoes={opcoesAgentes(agentes, [{ valor: '', rotulo: t('work.task.noAgent') }])}
          muda={setAgenteId}
        />
        <Botao tipo="principal" type="submit" icone="mais" pequeno>
          {t('work.task.create')}
        </Botao>
      </form>
      <div className="linha margem-baixo filtros-tarefas">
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
        <span className="espaco" />
        {arquivadas > 0 && (
          <span className="discreto pequeno">
            {arquivadas === 1
              ? t('work.task.archived.one', { n: arquivadas })
              : t('work.task.archived.other', { n: arquivadas })}
          </span>
        )}
      </div>
      <div className="quadro">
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
          return (
            <section
              key={estado}
              className={`coluna-quadro ${sobre === estado && arrastando ? 'sobre' : ''}`}
              aria-label={nome}
              onDragOver={(e) => {
                e.preventDefault()
                if (sobre !== estado) setSobre(estado)
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setSobre(null)
              }}
              onDrop={(e) => {
                const id = e.dataTransfer.getData('text/plain')
                const tf = tarefas.find((x) => x.id === id)
                if (tf && tf.estado !== estado) move(tf, estado)
                setSobre(null)
                setArrastando(null)
              }}
            >
              <h2>
                {nome} <span className="discreto">{doEstado.length}</span>
                {estado === 'feita' && doEstado.length > 0 && (
                  <button
                    type="button"
                    className="link-botao pequeno coluna-acao"
                    onClick={() => api.arquivaFeitas(ws)}
                    title={t('work.task.archiveDoneTitle')}
                  >
                    {t('work.task.archive')}
                  </button>
                )}
              </h2>
              {doEstado.length === 0 && <p className="coluna-vazia">{t('work.task.dragHere')}</p>}
              {doEstado.map((tf) => {
                const a = agentes.find((x) => x.id === tf.agenteId)
                const p = tf.prazo && tf.estado !== 'feita' ? textoPrazo(tf.prazo) : null
                return (
                  <article
                    key={tf.id}
                    className={`cartao-tarefa prioridade-${tf.prioridade} ${arrastando === tf.id ? 'arrastando' : ''}`}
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
                    <span className="cartao-tarefa-alca" aria-hidden="true">
                      <Icone nome="alca" tamanho={14} />
                    </span>
                    <button
                      type="button"
                      className="cartao-tarefa-titulo"
                      aria-expanded={aberta === tf.id}
                      onClick={() => {
                        setAberta(aberta === tf.id ? null : tf.id)
                        setComentario('')
                        setDescricao(null)
                      }}
                    >
                      {tf.prioridade === 'alta' && (
                        <span className="marca-prioridade" title={t('work.task.highPriority')}>
                          <Icone nome="bandeira" tamanho={12} />
                        </span>
                      )}
                      {tf.titulo}
                    </button>
                    <div className="linha">
                      <span className="discreto">#{tf.numero}</span>
                      {p && (
                        <span className={`prazo-tarefa papel-texto-${p.papel}`}>
                          <Icone nome="calendario" tamanho={12} /> {p.texto}
                        </span>
                      )}
                      {tf.comentarios.length > 0 && (
                        <span className="discreto pequeno">
                          <Icone nome="conversa" tamanho={12} /> {tf.comentarios.length}
                        </span>
                      )}
                      <span className="espaco" />
                      {a && (
                        <span className="linha pequeno" title={a.nome}>
                          <Broto
                            cor={a.cor}
                            agenteId={a.id}
                            estado={a.estado}
                            expressao={a.expressao}
                            tamanho={24}
                          />
                        </span>
                      )}
                      {estado === 'a_fazer' && a && (
                        <Botao
                          pequeno
                          tipo="fantasma"
                          icone="play"
                          onClick={() => api.comecaTarefa(ws, tf.id)}
                        >
                          {t('work.task.start')}
                        </Botao>
                      )}
                    </div>
                    {aberta === tf.id && (
                      <div className="tarefa-detalhe">
                        {descricao?.id === tf.id ? (
                          <form
                            className="tarefa-descricao"
                            onSubmit={async (e) => {
                              e.preventDefault()
                              await muda(tf, { descricao: descricao.texto })
                              setDescricao(null)
                            }}
                          >
                            <textarea
                              autoFocus
                              rows={3}
                              value={descricao.texto}
                              onChange={(e) => setDescricao({ id: tf.id, texto: e.target.value })}
                              aria-label={t('work.task.detailsLabel')}
                            />
                            <span className="linha">
                              <span className="espaco" />
                              <Botao pequeno tipo="fantasma" onClick={() => setDescricao(null)}>
                                {t('work.task.cancel')}
                              </Botao>
                              <Botao pequeno tipo="principal" type="submit">
                                {t('work.task.save')}
                              </Botao>
                            </span>
                          </form>
                        ) : (
                          <button
                            type="button"
                            className="tarefa-descricao-texto"
                            onClick={() => setDescricao({ id: tf.id, texto: tf.descricao })}
                          >
                            {tf.descricao || <span className="discreto">{t('work.task.addDetails')}</span>}
                          </button>
                        )}
                        <div className="tarefa-campos">
                          <label>
                            <span>{t('work.task.agent')}</span>
                            <Escolha
                              rotulo={t('work.task.agent')}
                              tamanho="p"
                              cheia
                              valor={tf.agenteId ?? ''}
                              opcoes={opcoesAgentes(agentes, [{ valor: '', rotulo: t('work.task.noAgent') }])}
                              muda={(v) => muda(tf, { agenteId: v || null })}
                            />
                          </label>
                          <label>
                            <span>{t('work.task.stage')}</span>
                            <Escolha<EstadoTarefa>
                              rotulo={t('work.task.stage')}
                              tamanho="p"
                              cheia
                              valor={tf.estado}
                              opcoes={COLUNAS.map(([k, n]) => ({ valor: k, rotulo: t(n) }))}
                              muda={(v) => move(tf, v)}
                            />
                          </label>
                          <label>
                            <span>{t('work.task.deadline')}</span>
                            <DataEscolha
                              rotulo={t('work.task.deadline')}
                              tamanho="p"
                              valor={diaDoInput(tf.prazo)}
                              muda={(v) =>
                                muda(tf, { prazo: v ? new Date(`${v}T00:00:00`).getTime() : null })
                              }
                            />
                          </label>
                          <label>
                            <span>{t('work.task.priority')}</span>
                            <Escolha<Tarefa['prioridade']>
                              rotulo={t('work.task.priority')}
                              tamanho="p"
                              cheia
                              valor={tf.prioridade}
                              opcoes={[
                                {
                                  valor: 'alta',
                                  rotulo: t('work.task.high'),
                                  marca: <Icone nome="bandeira" tamanho={13} className="papel-texto-erro" />,
                                },
                                { valor: 'normal', rotulo: t('work.task.normal') },
                                { valor: 'baixa', rotulo: t('work.task.low') },
                              ]}
                              muda={(v) => muda(tf, { prioridade: v })}
                            />
                          </label>
                        </div>
                        {(tf.provas.length > 0 || tf.estado === 'revisao') && (
                          <div className="tarefa-plano">
                            <strong className="pequeno">
                              {t('work.task.proofs')}
                              {tf.provas.length ? ` · ${tf.provas.length}` : ''}
                            </strong>
                            <Provas ws={ws} provas={tf.provas} />
                          </div>
                        )}
                        {tf.plano.length > 0 && (
                          <div className="tarefa-plano">
                            <div className="linha">
                              <strong className="pequeno">
                                {t('work.task.plan', {
                                  done: tf.plano.filter((i) => i.feito).length,
                                  total: tf.plano.length,
                                })}
                              </strong>
                              <span className="espaco" />
                              <span className="pequeno discreto linha-curta">
                                <Interruptor
                                  rotulo={t('work.task.keepGoing')}
                                  ligado={tf.continuar}
                                  muda={(v) => muda(tf, { continuar: v })}
                                />
                                {t('work.task.keepsGoing')}
                              </span>
                            </div>
                            <ol>
                              {tf.plano.map((i) => (
                                <li key={i.id} className={i.feito ? 'feito' : ''}>
                                  <Icone nome={i.feito ? 'feito' : 'relogio'} tamanho={13} />
                                  <span>
                                    {i.texto}
                                    {i.verificacao && <small className="discreto">{i.verificacao}</small>}
                                  </span>
                                </li>
                              ))}
                            </ol>
                            {tf.progresso.length > 0 && (
                              <p className="discreto pequeno">
                                {t('work.task.lastRecord', { text: tf.progresso.at(-1)?.texto ?? '' })}
                              </p>
                            )}
                          </div>
                        )}
                        {tf.comentarios.length > 0 && (
                          <ul className="tarefa-comentarios">
                            {tf.comentarios.map((c) => (
                              <li key={c.id}>
                                <strong>{autor(c)}</strong>{' '}
                                <span className="discreto pequeno">{quando(c.em)}</span>
                                <p>{c.texto}</p>
                              </li>
                            ))}
                          </ul>
                        )}
                        <form
                          className="linha"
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
                          <Botao pequeno type="submit" disabled={!comentario.trim()}>
                            {t('work.task.send')}
                          </Botao>
                        </form>
                        <div className="linha">
                          {tf.conversaId && (
                            <Botao
                              pequeno
                              tipo="fantasma"
                              icone="conversa"
                              onClick={() => vai(`/w/${ws}/c/${tf.conversaId}`)}
                            >
                              {t('work.task.conversation')}
                            </Botao>
                          )}
                          <span className="espaco" />
                          {tf.estado === 'feita' && (
                            <Botao
                              pequeno
                              tipo="fantasma"
                              icone="arquivo"
                              onClick={() => muda(tf, { arquivada: true })}
                            >
                              {t('work.task.archive')}
                            </Botao>
                          )}
                          <Botao
                            pequeno
                            tipo="perigo"
                            icone="lixo"
                            onClick={async () => {
                              await api.apagaTarefa(ws, tf.id)
                              setTarefas((l) => l.filter((x) => x.id !== tf.id))
                            }}
                          >
                            {t('work.task.delete')}
                          </Botao>
                        </div>
                      </div>
                    )}
                  </article>
                )
              })}
            </section>
          )
        })}
      </div>
    </section>
  )
}
