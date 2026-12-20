import type { EstadoTarefa, Tarefa } from '@broto/tipos'
import { type FormEvent, useState } from 'react'
import { api } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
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

const ABAS: [string, string][] = [
  ['tarefas', 'Tarefas'],
  ['rotinas', 'Rotinas'],
  ['operacao', 'Operação'],
  ['organizacao', 'Organização'],
]

export function Trabalho({ aba }: { aba: string }) {
  const ws = useEstado((e) => e.ws) as string
  return (
    <PaginaComAbas
      titulo="Trabalho"
      atual={aba}
      ir={(k) => vai(`/w/${ws}/trabalho/${k}`)}
      largura={aba === 'rotinas' ? 'media' : 'larga'}
      abas={ABAS.map(([k, r]) => ({
        chave: k,
        rotulo: r,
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

const COLUNAS: [EstadoTarefa, string][] = [
  ['a_fazer', 'A fazer'],
  ['fazendo', 'Fazendo'],
  ['revisao', 'Em revisão'],
  ['feita', 'Feito'],
]

const PESO: Record<Tarefa['prioridade'], number> = { alta: 0, normal: 1, baixa: 2 }

function Tarefas() {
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
  const move = (t: Tarefa, estado: EstadoTarefa) => {
    setTarefas((l) => l.map((x) => (x.id === t.id ? { ...x, estado } : x)))
    return api.mudaTarefa(ws, t.id, { estado })
  }
  const muda = (t: Tarefa, d: Partial<Tarefa>) => {
    setTarefas((l) => l.map((x) => (x.id === t.id ? { ...x, ...d } : x)))
    return api.mudaTarefa(ws, t.id, d)
  }
  const autor = (c: Tarefa['comentarios'][number]) =>
    c.autorTipo === 'agente'
      ? (agentes.find((a) => a.id === c.autorId)?.nome ?? 'Agente')
      : (membros.find((m) => m.id === c.autorId)?.nome ?? 'Alguém')
  const visiveis = tarefas.filter(
    (t) => !t.arquivada && (!filtro || (filtro === 'sem' ? !t.agenteId : t.agenteId === filtro)),
  )
  const arquivadas = tarefas.filter((t) => t.arquivada).length
  return (
    <section>
      <form className="nova-tarefa" onSubmit={cria}>
        <input
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          placeholder="Nova tarefa…"
          aria-label="Título da tarefa"
        />
        <Escolha
          rotulo="Para quem"
          valor={agenteId}
          opcoes={opcoesAgentes(agentes, [{ valor: '', rotulo: 'Sem agente' }])}
          muda={setAgenteId}
        />
        <Botao tipo="principal" type="submit" icone="mais" pequeno>
          Criar
        </Botao>
      </form>
      <div className="linha margem-baixo filtros-tarefas">
        <Escolha
          rotulo="Mostrar tarefas de"
          tamanho="p"
          valor={filtro}
          opcoes={opcoesAgentes(agentes, [
            { valor: '', rotulo: 'Todos os agentes' },
            { valor: 'sem', rotulo: 'Sem agente' },
          ])}
          muda={setFiltro}
        />
        <span className="espaco" />
        {arquivadas > 0 && (
          <span className="discreto pequeno">
            {arquivadas} {arquivadas === 1 ? 'arquivada' : 'arquivadas'}
          </span>
        )}
      </div>
      <div className="quadro">
        {COLUNAS.map(([estado, nome]) => {
          const doEstado = visiveis
            .filter((t) => t.estado === estado)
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
                const t = tarefas.find((x) => x.id === id)
                if (t && t.estado !== estado) move(t, estado)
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
                    title="Tirar as feitas do quadro"
                  >
                    Arquivar
                  </button>
                )}
              </h2>
              {doEstado.length === 0 && <p className="coluna-vazia">Arraste uma tarefa para cá</p>}
              {doEstado.map((t) => {
                const a = agentes.find((x) => x.id === t.agenteId)
                const p = t.prazo && t.estado !== 'feita' ? textoPrazo(t.prazo) : null
                return (
                  <article
                    key={t.id}
                    className={`cartao-tarefa prioridade-${t.prioridade} ${arrastando === t.id ? 'arrastando' : ''}`}
                    draggable
                    title="Arraste para mudar de etapa"
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', t.id)
                      e.dataTransfer.effectAllowed = 'move'
                      setArrastando(t.id)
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
                      aria-expanded={aberta === t.id}
                      onClick={() => {
                        setAberta(aberta === t.id ? null : t.id)
                        setComentario('')
                        setDescricao(null)
                      }}
                    >
                      {t.prioridade === 'alta' && (
                        <span className="marca-prioridade" title="Prioridade alta">
                          <Icone nome="bandeira" tamanho={12} />
                        </span>
                      )}
                      {t.titulo}
                    </button>
                    <div className="linha">
                      <span className="discreto">#{t.numero}</span>
                      {p && (
                        <span className={`prazo-tarefa papel-texto-${p.papel}`}>
                          <Icone nome="calendario" tamanho={12} /> {p.texto}
                        </span>
                      )}
                      {t.comentarios.length > 0 && (
                        <span className="discreto pequeno">
                          <Icone nome="conversa" tamanho={12} /> {t.comentarios.length}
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
                          onClick={() => api.comecaTarefa(ws, t.id)}
                        >
                          Começar
                        </Botao>
                      )}
                    </div>
                    {aberta === t.id && (
                      <div className="tarefa-detalhe">
                        {descricao?.id === t.id ? (
                          <form
                            className="tarefa-descricao"
                            onSubmit={async (e) => {
                              e.preventDefault()
                              await muda(t, { descricao: descricao.texto })
                              setDescricao(null)
                            }}
                          >
                            <textarea
                              autoFocus
                              rows={3}
                              value={descricao.texto}
                              onChange={(e) => setDescricao({ id: t.id, texto: e.target.value })}
                              aria-label="Detalhes da tarefa"
                            />
                            <span className="linha">
                              <span className="espaco" />
                              <Botao pequeno tipo="fantasma" onClick={() => setDescricao(null)}>
                                Cancelar
                              </Botao>
                              <Botao pequeno tipo="principal" type="submit">
                                Salvar
                              </Botao>
                            </span>
                          </form>
                        ) : (
                          <button
                            type="button"
                            className="tarefa-descricao-texto"
                            onClick={() => setDescricao({ id: t.id, texto: t.descricao })}
                          >
                            {t.descricao || <span className="discreto">Adicionar detalhes…</span>}
                          </button>
                        )}
                        <div className="tarefa-campos">
                          <label>
                            <span>Agente</span>
                            <Escolha
                              rotulo="Agente"
                              tamanho="p"
                              cheia
                              valor={t.agenteId ?? ''}
                              opcoes={opcoesAgentes(agentes, [{ valor: '', rotulo: 'Sem agente' }])}
                              muda={(v) => muda(t, { agenteId: v || null })}
                            />
                          </label>
                          <label>
                            <span>Etapa</span>
                            <Escolha<EstadoTarefa>
                              rotulo="Etapa"
                              tamanho="p"
                              cheia
                              valor={t.estado}
                              opcoes={COLUNAS.map(([k, n]) => ({ valor: k, rotulo: n }))}
                              muda={(v) => move(t, v)}
                            />
                          </label>
                          <label>
                            <span>Prazo</span>
                            <DataEscolha
                              rotulo="Prazo"
                              tamanho="p"
                              valor={diaDoInput(t.prazo)}
                              muda={(v) => muda(t, { prazo: v ? new Date(`${v}T00:00:00`).getTime() : null })}
                            />
                          </label>
                          <label>
                            <span>Prioridade</span>
                            <Escolha<Tarefa['prioridade']>
                              rotulo="Prioridade"
                              tamanho="p"
                              cheia
                              valor={t.prioridade}
                              opcoes={[
                                {
                                  valor: 'alta',
                                  rotulo: 'Alta',
                                  marca: <Icone nome="bandeira" tamanho={13} className="papel-texto-erro" />,
                                },
                                { valor: 'normal', rotulo: 'Normal' },
                                { valor: 'baixa', rotulo: 'Baixa' },
                              ]}
                              muda={(v) => muda(t, { prioridade: v })}
                            />
                          </label>
                        </div>
                        {(t.provas.length > 0 || t.estado === 'revisao') && (
                          <div className="tarefa-plano">
                            <strong className="pequeno">
                              Provas{t.provas.length ? ` · ${t.provas.length}` : ''}
                            </strong>
                            <Provas ws={ws} provas={t.provas} />
                          </div>
                        )}
                        {t.plano.length > 0 && (
                          <div className="tarefa-plano">
                            <div className="linha">
                              <strong className="pequeno">
                                Plano do agente · {t.plano.filter((i) => i.feito).length}/{t.plano.length}
                              </strong>
                              <span className="espaco" />
                              <span className="pequeno discreto linha-curta">
                                <Interruptor
                                  rotulo="Continuar sozinho"
                                  ligado={t.continuar}
                                  muda={(v) => muda(t, { continuar: v })}
                                />
                                Continua sozinho
                              </span>
                            </div>
                            <ol>
                              {t.plano.map((i) => (
                                <li key={i.id} className={i.feito ? 'feito' : ''}>
                                  <Icone nome={i.feito ? 'feito' : 'relogio'} tamanho={13} />
                                  <span>
                                    {i.texto}
                                    {i.verificacao && <small className="discreto">{i.verificacao}</small>}
                                  </span>
                                </li>
                              ))}
                            </ol>
                            {t.progresso.length > 0 && (
                              <p className="discreto pequeno">Último registro: {t.progresso.at(-1)?.texto}</p>
                            )}
                          </div>
                        )}
                        {t.comentarios.length > 0 && (
                          <ul className="tarefa-comentarios">
                            {t.comentarios.map((c) => (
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
                            await api.comentaTarefa(ws, t.id, comentario.trim())
                            setComentario('')
                          }}
                        >
                          <input
                            value={comentario}
                            onChange={(e) => setComentario(e.target.value)}
                            placeholder="Comentar…"
                            aria-label="Comentário"
                          />
                          <Botao pequeno type="submit" disabled={!comentario.trim()}>
                            Enviar
                          </Botao>
                        </form>
                        <div className="linha">
                          {t.conversaId && (
                            <Botao
                              pequeno
                              tipo="fantasma"
                              icone="conversa"
                              onClick={() => vai(`/w/${ws}/c/${t.conversaId}`)}
                            >
                              Conversa
                            </Botao>
                          )}
                          <span className="espaco" />
                          {t.estado === 'feita' && (
                            <Botao
                              pequeno
                              tipo="fantasma"
                              icone="arquivo"
                              onClick={() => muda(t, { arquivada: true })}
                            >
                              Arquivar
                            </Botao>
                          )}
                          <Botao
                            pequeno
                            tipo="perigo"
                            icone="lixo"
                            onClick={async () => {
                              await api.apagaTarefa(ws, t.id)
                              setTarefas((l) => l.filter((x) => x.id !== t.id))
                            }}
                          >
                            Apagar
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
