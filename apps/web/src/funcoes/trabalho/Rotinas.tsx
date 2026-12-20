import type { Execucao } from '@broto/tipos'
import { proxima } from '@broto/tipos/cron'
import { useState } from 'react'
import { api, type RotinaD } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { EditorHorario, NovaRotina, UrlUmaVez } from '../../comum/NovaRotina'
import { useCarrega } from '../../ganchos/carga'
import { Broto } from '../../primitivas/Broto'
import { Botao, Campo, Etiqueta, hora, Interruptor, quando, Segmentado, Vazio } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { Modal } from '../../primitivas/Modal'
import { fraseDoAviso } from './rotinaAviso'

export function Rotinas() {
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [rotinas, setRotinas] = useState<RotinaD[]>([])
  const [nova, setNova] = useState(false)
  const [apagar, setApagar] = useState<string | null>(null)
  const [vista, setVista] = useState<'lista' | 'semana'>('lista')
  const [aberta, setAberta] = useState<string | null>(null)
  const fuso = useEstado((e) => e.painel?.workspace.ajustes.fuso) ?? 'America/Sao_Paulo'
  useCarrega(
    () =>
      api
        .rotinas(ws)
        .then(setRotinas)
        .catch(() => {}),
    [ws],
    { aviso: (a) => a.tipo === 'rotina' },
  )
  const ativas = rotinas.filter((r) => r.ativa)
  const paradas = rotinas.filter((r) => !r.ativa)
  const linha = (r: RotinaD) => {
    const a = agentes.find((x) => x.id === r.agenteId)
    return (
      <li key={r.id} className={`rotina-cartao ${aberta === r.id ? 'aberta' : ''}`}>
        {a && <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={28} />}
        <span className="item-textos">
          <span className="item-nome">{r.nome}</span>
          <span className="item-sub">
            {a?.nome} · {r.descricao}
            {r.ativa && r.proximaEm ? ` · próxima ${quando(r.proximaEm)}` : ''}
            {r.ultimaEm ? ` · última ${quando(r.ultimaEm)}` : ''}
          </span>
          {r.gatilho === 'webhook' && r.temEndereco && <EnderecoWebhook rotina={r} />}
          {r.aviso && <span className="item-sub aviso-rotina">{fraseDoAviso(r.aviso)}</span>}
        </span>
        <span className="rotina-selo">
          {r.ultimoEstado === 'falhou' && (
            <Etiqueta papel="erro" icone="aviso">
              falhou
            </Etiqueta>
          )}
        </span>
        <span className="linha acao-ao-passar">
          <Botao pequeno tipo="fantasma" icone="play" onClick={() => api.rodaRotina(ws, r.id)}>
            Rodar agora
          </Botao>
          <button
            type="button"
            className="botao-icone"
            aria-label={`Editar e ver o histórico de ${r.nome}`}
            aria-expanded={aberta === r.id}
            title="Editar e histórico"
            onClick={() => setAberta(aberta === r.id ? null : r.id)}
          >
            <Icone nome={aberta === r.id ? 'cima' : 'historico'} tamanho={15} />
          </button>
        </span>
        <span className="rotina-interruptor">
          {r.quando !== 'uma vez' && r.gatilho !== 'webhook' && (
            <Interruptor
              rotulo={`Rotina ${r.nome} ligada`}
              ligado={r.ativa}
              muda={(v) => api.mudaRotina(ws, r.id, { ativa: v })}
            />
          )}
        </span>
        <button
          type="button"
          className={`botao-icone ${apagar === r.id ? 'perigo' : ''}`}
          aria-label={apagar === r.id ? `Confirmar: apagar ${r.nome}` : `Apagar ${r.nome}`}
          title={apagar === r.id ? 'Clique de novo para apagar' : 'Apagar'}
          onClick={async () => {
            if (apagar !== r.id) {
              setApagar(r.id)
              setTimeout(() => setApagar((x) => (x === r.id ? null : x)), 3000)
              return
            }
            await api.apagaRotina(ws, r.id)
            setRotinas((l) => l.filter((x) => x.id !== r.id))
          }}
        >
          <Icone nome="lixo" tamanho={15} />
        </button>
        {aberta === r.id && <DetalheRotina rotina={r} fecha={() => setAberta(null)} />}
      </li>
    )
  }
  return (
    <section>
      <div className="linha margem-baixo">
        <Segmentado
          rotulo="Ver as rotinas"
          valor={vista}
          muda={setVista}
          opcoes={[
            { valor: 'lista', texto: 'Lista' },
            { valor: 'semana', texto: 'Semana' },
          ]}
        />
        <span className="espaco" />
        <Botao tipo="principal" pequeno icone="mais" onClick={() => setNova(true)}>
          Nova rotina
        </Botao>
      </div>
      {nova && (
        <section className="cartao">
          <NovaRotina fecha={() => setNova(false)} />
        </section>
      )}
      {rotinas.length === 0 && !nova ? (
        <Vazio
          titulo="Nenhuma rotina ainda"
          texto="Por exemplo: todo dia às 8h, o agente resume as notícias do seu setor."
        >
          <Botao tipo="principal" icone="mais" onClick={() => setNova(true)}>
            Nova rotina
          </Botao>
        </Vazio>
      ) : vista === 'semana' ? (
        <SemanaRotinas rotinas={rotinas} fuso={fuso} />
      ) : (
        <>
          {ativas.length > 0 && <ul className="lista-rotinas-grande">{ativas.map(linha)}</ul>}
          {paradas.length > 0 && (
            <>
              <p className="secao-titulo">PAUSADAS OU JÁ RODADAS</p>
              <ul className="lista-rotinas-grande">{paradas.map(linha)}</ul>
            </>
          )}
        </>
      )}
    </section>
  )
}

function DetalheRotina({ rotina: r, fecha }: { rotina: RotinaD; fecha: () => void }) {
  const ws = useEstado((e) => e.ws) as string
  const [nome, setNome] = useState(r.nome)
  const [quandoR, setQuandoR] = useState(r.quando === 'uma vez' || r.gatilho !== 'agenda' ? '' : r.quando)
  const [instrucao, setInstrucao] = useState(r.instrucao)
  const [vezes, setVezes] = useState<Execucao[] | null>(null)
  const [erro, setErro] = useState('')
  useCarrega(() => {
    api
      .execucoesDaRotina(ws, r.id)
      .then(setVezes)
      .catch(() => setVezes([]))
  }, [ws, r.id])
  const mudou = nome !== r.nome || instrucao !== r.instrucao || (quandoR && quandoR !== r.quando)
  return (
    <div className="rotina-detalhe">
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          setErro('')
          try {
            await api.mudaRotina(ws, r.id, {
              nome,
              instrucao,
              ...(quandoR && quandoR !== r.quando ? { quando: quandoR } : {}),
            })
            fecha()
          } catch (x) {
            setErro((x as Error).message)
          }
        }}
      >
        <Campo rotulo="Nome">
          <input value={nome} onChange={(e) => setNome(e.target.value)} required />
        </Campo>
        {quandoR && <EditorHorario valor={quandoR} muda={setQuandoR} />}
        <Campo rotulo="O que fazer">
          <textarea value={instrucao} onChange={(e) => setInstrucao(e.target.value)} rows={3} required />
        </Campo>
        {erro && <p className="erro-texto">{erro}</p>}
        {mudou && (
          <div className="linha">
            <span className="espaco" />
            <Botao pequeno tipo="principal" type="submit">
              Salvar
            </Botao>
          </div>
        )}
      </form>
      <p className="campo-rotulo">Últimas vezes</p>
      {vezes === null ? (
        <p className="discreto pequeno">Carregando…</p>
      ) : vezes.length === 0 ? (
        <p className="discreto pequeno">Ainda não rodou.</p>
      ) : (
        <ul className="historico-rotina">
          {vezes.map((e) => (
            <li key={e.id}>
              <Icone
                nome={e.estado === 'pronta' ? 'feito' : e.estado === 'falhou' ? 'falhou' : 'relogio'}
                tamanho={14}
                className={`papel-texto-${e.estado === 'falhou' ? 'erro' : e.estado === 'pronta' ? 'pronto' : 'neutro'}`}
              />
              <span className="item-textos">
                <span className="item-nome">
                  {quando(e.criadoEm)} · {hora(e.criadoEm)}
                </span>
                <span className="item-sub">
                  {e.erro ??
                    (e.estado === 'pronta'
                      ? `${e.passos.length} ${e.passos.length === 1 ? 'passo' : 'passos'} · ${(e.tokensEntrada + e.tokensSaida).toLocaleString('pt-BR')} tokens`
                      : e.estado)}
                </span>
              </span>
              {e.conversaId && (
                <button
                  type="button"
                  className="link-botao pequeno"
                  onClick={() => vai(`/w/${ws}/c/${e.conversaId}`)}
                >
                  Ver
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function SemanaRotinas({ rotinas, fuso }: { rotinas: RotinaD[]; fuso: string }) {
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const hoje = new Date()
  hoje.setHours(0, 0, 0, 0)
  const ini = hoje.getTime()
  const fim = ini + 7 * 86_400_000
  type Vez = { r: RotinaD; em: number; feita: boolean }
  const vezes: Vez[] = []
  for (const r of rotinas) {
    if (r.ultimaEm && r.ultimaEm >= ini) vezes.push({ r, em: r.ultimaEm, feita: true })
    if (!r.ativa || r.gatilho !== 'agenda') continue
    if (r.quando === 'uma vez') {
      if (r.proximaEm && r.proximaEm < fim) vezes.push({ r, em: r.proximaEm, feita: false })
      continue
    }
    let t = Date.now()
    for (let i = 0; i < 40; i++) {
      try {
        t = proxima(r.quando, t, fuso)
      } catch {
        break
      }
      if (t >= fim) break
      vezes.push({ r, em: t, feita: false })
    }
  }
  const dias = Array.from({ length: 7 }, (_, i) => ini + i * 86_400_000)
  return (
    <div className="semana-rotinas">
      {dias.map((d, i) => {
        const doDia = vezes.filter((v) => v.em >= d && v.em < d + 86_400_000).sort((a, b) => a.em - b.em)
        const data = new Date(d)
        return (
          <section key={d} className={`semana-dia ${i === 0 ? 'hoje' : ''}`}>
            <header>
              <span>{i === 0 ? 'Hoje' : data.toLocaleDateString('pt-BR', { weekday: 'short' })}</span>
              <strong>{data.getDate()}</strong>
            </header>
            {doDia.length === 0 ? (
              <p className="discreto pequeno">nada</p>
            ) : (
              doDia.map((v) => {
                const a = agentes.find((x) => x.id === v.r.agenteId)
                const falhou = v.feita && v.r.ultimoEstado === 'falhou'
                return (
                  <div
                    key={`${v.r.id}-${v.em}`}
                    className={`semana-vez ${v.feita ? 'feita' : ''} ${falhou ? 'falhou' : ''}`}
                    title={`${v.r.nome} · ${a?.nome ?? ''}`}
                  >
                    <span className="semana-hora">{hora(v.em)}</span>
                    {a && (
                      <Broto
                        cor={a.cor}
                        agenteId={a.id}
                        estado={a.estado}
                        expressao={a.expressao}
                        tamanho={20}
                      />
                    )}
                    <span className="semana-nome">{v.r.nome}</span>
                  </div>
                )
              })
            )}
          </section>
        )
      })}
    </div>
  )
}

function EnderecoWebhook({ rotina }: { rotina: RotinaD }) {
  const ws = useEstado((e) => e.ws) as string
  const [confirma, setConfirma] = useState(false)
  const [url, setUrl] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const gera = async () => {
    setErro('')
    setConfirma(false)
    try {
      setUrl((await api.novaUrlRotina(ws, rotina.id)).url)
    } catch (x) {
      setErro(`${(x as Error).message} A URL atual continua valendo.`)
    }
  }
  if (url)
    return <UrlUmaVez url={url} aviso="O endereço antigo já parou de funcionar." fecha={() => setUrl(null)} />
  return (
    <span className="webhook">
      <Icone nome="link" tamanho={13} />
      <span>Endereço secreto guardado. Não aparece de novo.</span>
      <button type="button" className="link-botao pequeno" onClick={() => setConfirma(true)}>
        Gerar nova URL
      </button>
      {erro && <span className="erro-texto">{erro}</span>}
      {confirma && (
        <Modal
          titulo="Gerar nova URL?"
          texto="A URL atual para de funcionar na hora. Quem a usa precisa trocar."
          fecha={() => setConfirma(false)}
          rodape={
            <>
              <Botao tipo="fantasma" onClick={() => setConfirma(false)}>
                Cancelar
              </Botao>
              <Botao tipo="principal" onClick={gera}>
                Gerar nova URL
              </Botao>
            </>
          }
        />
      )}
    </span>
  )
}
