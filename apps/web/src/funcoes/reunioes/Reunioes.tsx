import type { EventoAgenda, PerguntaReuniao, Reuniao, SituacaoAgenda } from '@broto/tipos'
import { type ReactNode, useRef, useState } from 'react'
import { api } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { useAvisos } from '../../ganchos/avisos'
import { useCarrega } from '../../ganchos/carga'
import { useRolaAte } from '../../ganchos/dom'
import { useVoltaNoEndereco } from '../../ganchos/endereco'
import { useAte } from '../../ganchos/tempo'
import { avisa } from '../../primitivas/Avisos'
import { Botao, BotaoIcone, Etiqueta, hora, Vazio } from '../../primitivas/base'
import { Esqueleto, Falha } from '../../primitivas/Estados'
import { relogio } from '../../primitivas/gravador'
import { Icone } from '../../primitivas/Icone'
import { Texto } from '../../primitivas/Texto'
import {
  comecaReuniao,
  noAppDoComputador,
  religaSomDaChamada,
  type SituacaoFonte,
  useGravacaoReuniao,
} from './gravaReuniao'
import { AcoesAbertas, AntesDaReuniao } from './NotasExtras'
import { PaginaReuniao } from './PaginaReuniao'

export function Reunioes({ id }: { id?: string | undefined }) {
  return id ? <PaginaReuniao key={id} id={id} /> : <ListaReunioes />
}

const tituloDeAgora = () =>
  `Reunião de ${new Date().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`

export const dia = (t: number) => {
  const d = new Date(t).setHours(0, 0, 0, 0)
  const hoje = new Date().setHours(0, 0, 0, 0)
  if (d === hoje) return 'Hoje'
  if (d === hoje - 86_400_000) return 'Ontem'
  if (d === hoje + 86_400_000) return 'Amanhã'
  return new Date(t).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
}

export const minutos = (ms: number) => {
  const m = Math.max(1, Math.round(ms / 60_000))
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`
}

const previa = (r: Reuniao) =>
  (r.resumo ?? r.notas)
    .split('\n')
    .map((l) =>
      l
        .replace(/^[#>\-*\s[\]x]+/, '')
        .replace(/[*_`]/g, '')
        .trim(),
    )
    .find((l) => l.length > 3) ?? ''

export type Pessoa = { nome: string | null; email: string }

export const nomeDe = (p: Pessoa) => p.nome ?? p.email.split('@')[0] ?? p.email

const iniciais = (p: Pessoa) =>
  nomeDe(p)
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0]?.toUpperCase())
    .join('')

export function Rostos({ pessoas, max = 3 }: { pessoas: Pessoa[]; max?: number }) {
  if (!pessoas.length) return null
  return (
    <span className="rostos" title={pessoas.map(nomeDe).join(', ')}>
      {pessoas.slice(0, max).map((p) => (
        <span key={p.email} className="rosto" title={nomeDe(p)}>
          {iniciais(p)}
        </span>
      ))}
      {pessoas.length > max && <span className="rosto mais">+{pessoas.length - max}</span>}
    </span>
  )
}

const BARRAS = [
  ['a', 0.55],
  ['b', 1],
  ['c', 0.75],
  ['d', 0.4],
] as const

export function Ondas({ nivel }: { nivel: number }) {
  return (
    <span className="ondas" aria-hidden="true">
      {BARRAS.map(([chave, f]) => (
        <span key={chave} style={{ transform: `scaleY(${Math.max(0.18, Math.min(1, nivel * f * 1.4))})` }} />
      ))}
    </span>
  )
}

function useGravar(ws: string) {
  const [abrindo, setAbrindo] = useState(false)
  const grava = async (evento?: EventoAgenda) => {
    setAbrindo(true)
    try {
      const r = await comecaReuniao(ws, evento?.titulo ?? tituloDeAgora(), evento?.id)
      vai(`/w/${ws}/reunioes/${r.id}`)
    } catch (e) {
      avisa((e as Error).message, { erro: true })
    } finally {
      setAbrindo(false)
    }
  }
  return { abrindo, grava }
}

const entraEGrava = (e: EventoAgenda, grava: (e: EventoAgenda) => Promise<void>) => {
  void grava(e)
  if (e.link) window.open(e.link, '_blank', 'noopener')
}

export const hostDo = (link: string) => {
  try {
    return new URL(link).hostname.replace(/^www\./, '')
  } catch {
    return link
  }
}

export function BarraPergunta({
  ws,
  reuniaoId,
  sugestoes,
  placeholder,
  antes,
}: {
  ws: string
  reuniaoId: string | null
  sugestoes: string[]
  placeholder: string
  antes?: ReactNode
}) {
  const [conversa, setConversa] = useState<(PerguntaReuniao & { chave: number })[]>([])
  const contador = useRef(0)
  const [esperando, setEsperando] = useState<string | null>(null)
  const [texto, setTexto] = useState('')
  const fim = useRef<HTMLDivElement>(null)
  const total = conversa.length
  useRolaAte(() => (total || esperando ? fim.current : null), [total, esperando], {
    block: 'nearest',
    behavior: 'smooth',
  })
  const pergunta = async (q: string) => {
    const p = q.trim()
    if (!p || esperando) return
    setTexto('')
    setEsperando(p)
    try {
      const r = await api.perguntaReuniao(
        ws,
        reuniaoId,
        p,
        conversa.map(({ pergunta, resposta }) => ({ pergunta, resposta })),
      )
      contador.current++
      setConversa((c) => [...c, { ...r, chave: contador.current }])
    } catch (e) {
      avisa((e as Error).message, { erro: true })
      setTexto(p)
    } finally {
      setEsperando(null)
    }
  }
  return (
    <>
      {(total > 0 || esperando) && (
        <section className="perguntas" aria-label="Perguntas">
          {conversa.map((c) => (
            <div key={c.chave} className="pergunta">
              <p className="pergunta-q">{c.pergunta}</p>
              <div className="pergunta-r">
                <Texto texto={c.resposta} />
                <BotaoIcone
                  icone="copiar"
                  rotulo="Copiar a resposta"
                  onClick={() =>
                    navigator.clipboard.writeText(c.resposta).then(
                      () => avisa('Copiado.'),
                      () => avisa('Não deu para copiar.', { erro: true }),
                    )
                  }
                />
              </div>
            </div>
          ))}
          {esperando && (
            <div className="pergunta">
              <p className="pergunta-q">{esperando}</p>
              <p className="pergunta-r pensando" role="status">
                <span className="girando pequeno" aria-hidden="true" /> Lendo as reuniões…
              </p>
            </div>
          )}
          <div ref={fim} />
        </section>
      )}
      <div className="barra-inferior">
        {!total && !esperando && (
          <div className="sugestoes-pergunta">
            {sugestoes.map((s) => (
              <button key={s} type="button" onClick={() => void pergunta(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
        <form
          className="barra-pergunta"
          onSubmit={(e) => {
            e.preventDefault()
            void pergunta(texto)
          }}
        >
          {antes}
          <input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder={placeholder}
            aria-label={placeholder}
            disabled={Boolean(esperando)}
          />
          <button
            type="submit"
            className="campo-enviar"
            aria-label="Perguntar"
            disabled={!texto.trim() || Boolean(esperando)}
          >
            <Icone nome="enviar" tamanho={15} />
          </button>
        </form>
      </div>
    </>
  )
}

function ListaReunioes() {
  const ws = useEstado((e) => e.ws) as string
  const gravacao = useGravacaoReuniao()
  const [lista, setLista] = useState<Reuniao[] | null>(null)
  const [falhou, setFalhou] = useState(false)
  const { abrindo, grava } = useGravar(ws)

  useCarrega(
    () =>
      api
        .reunioes(ws)
        .then((l) => {
          setLista(l)
          setFalhou(false)
        })
        .catch(() => setFalhou(true)),
    [ws],
    { aviso: (a) => a.tipo === 'reuniao' },
  )

  const grupos: [string, Reuniao[]][] = []
  for (const r of lista ?? []) {
    const d = dia(r.inicio)
    const g = grupos.find(([x]) => x === d)
    if (g) g[1].push(r)
    else grupos.push([d, [r]])
  }

  return (
    <div className="pagina pagina-reunioes">
      <div className="pagina-coluna media reunioes">
        <header className="pagina-topo">
          <div>
            <h1>Reuniões</h1>
          </div>
          <div className="topo-secao-acoes">
            {gravacao ? (
              <Botao
                tipo="principal"
                icone="mic"
                onClick={() => vai(`/w/${ws}/reunioes/${gravacao.reuniaoId}`)}
              >
                Voltar à reunião
              </Botao>
            ) : (
              <Botao tipo="principal" icone="mic" disabled={abrindo} onClick={() => grava()}>
                {abrindo ? 'Abrindo…' : 'Gravar agora'}
              </Botao>
            )}
          </div>
        </header>
        <Agenda ws={ws} gravando={Boolean(gravacao)} grava={grava} />
        <AcoesAbertas ws={ws} />
        {falhou && !lista ? (
          <Falha aoTentar={() => location.reload()} />
        ) : !lista ? (
          <Esqueleto linhas={4} />
        ) : !lista.length ? (
          <Vazio
            titulo="Nenhuma reunião ainda"
            texto={
              noAppDoComputador()
                ? 'Grave a próxima chamada: o app ouve você e o som da chamada, sem robô. Anote o que importa; no fim, a IA completa as notas.'
                : 'Grave a próxima chamada: escolha a aba dela e marque "Compartilhar áudio da aba". No app de computador, o som vem sozinho.'
            }
          />
        ) : (
          grupos.map(([d, rs]) => (
            <section key={d} className="reunioes-grupo">
              <h2>{d}</h2>
              <ul>
                {rs.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      className="reuniao-item"
                      onClick={() => vai(`/w/${ws}/reunioes/${r.id}`)}
                    >
                      <span className="reuniao-item-icone" aria-hidden="true">
                        <Icone nome={r.estado === 'gravando' ? 'mic' : 'arquivo'} tamanho={15} />
                      </span>
                      <span className="reuniao-item-texto">
                        <span className="reuniao-item-topo">
                          <strong>{r.titulo}</strong>
                          {r.estado === 'gravando' && <Etiqueta papel="ao-vivo">Gravando</Etiqueta>}
                          {r.estado === 'resumindo' && <Etiqueta papel="ia">Escrevendo</Etiqueta>}
                          {r.estado === 'falhou' && <Etiqueta papel="erro">Sem notas da IA</Etiqueta>}
                        </span>
                        {previa(r) && <span className="reuniao-item-previa">{previa(r)}</span>}
                      </span>
                      <Rostos pessoas={r.evento?.participantes ?? []} />
                      <span className="reuniao-item-meta">
                        {hora(r.inicio)}
                        {r.fim ? ` · ${minutos(r.fim - r.inicio)}` : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
        {!!lista?.length && (
          <BarraPergunta
            ws={ws}
            reuniaoId={null}
            placeholder="Pergunte sobre as suas reuniões"
            sugestoes={['O que eu prometi esta semana?', 'Quais decisões tomamos?', 'Resuma a minha semana']}
          />
        )}
      </div>
    </div>
  )
}

function Agenda({
  ws,
  gravando,
  grava,
}: {
  ws: string
  gravando: boolean
  grava: (e?: EventoAgenda) => Promise<void>
}) {
  const [a, setA] = useState<SituacaoAgenda | null>(null)
  const [ligando, setLigando] = useState(false)
  useCarrega(
    () =>
      api
        .agenda(ws)
        .then(setA)
        .catch(() => {}),
    [ws],
    { aCada: 60_000 },
  )
  useVoltaNoEndereco(({ busca }) => {
    if (busca.get('agenda') === 'ligada')
      avisa('Google Agenda ligado. O broto avisa na hora de cada reunião.')
    if (busca.get('agenda') === 'erro') avisa(busca.get('motivo') ?? 'A agenda não ligou.', { erro: true })
    return busca.has('agenda')
  })
  if (!a?.disponivel) return null
  if (!a.conectada)
    return (
      <div className="agenda-ligar">
        <span className="agenda-ligar-icone" aria-hidden="true">
          <Icone nome="calendario" tamanho={18} />
        </span>
        <div>
          <strong>Siga a sua agenda</strong>
          <p>
            Na hora de cada reunião, o broto avisa e grava com um toque, já com o nome e quem foi convidado.
          </p>
        </div>
        <Botao
          disabled={ligando}
          onClick={async () => {
            setLigando(true)
            try {
              location.href = (await api.ligaAgenda(ws)).url
            } catch (e) {
              avisa((e as Error).message, { erro: true })
              setLigando(false)
            }
          }}
        >
          Ligar o Google Agenda
        </Botao>
      </div>
    )
  const agora = Date.now()
  const proximas = a.eventos.filter((e) => !e.diaInteiro && !e.recusado && e.fim > agora).slice(0, 4)
  return (
    <section className="agenda">
      <h2>Em seguida</h2>
      {a.erro ? (
        <p className="agenda-vazia">{a.erro}</p>
      ) : !proximas.length ? (
        <p className="agenda-vazia">Nada na agenda nas próximas 24 horas.</p>
      ) : (
        <ul>
          {proximas.map((e) => {
            const agoraMesmo = e.inicio - 5 * 60_000 <= agora
            return (
              <li key={e.id} className={`agenda-evento ${agoraMesmo ? 'agora' : ''}`}>
                <span className="agenda-data">
                  <span>{dia(e.inicio) === 'Hoje' ? 'Hoje' : dia(e.inicio).slice(0, 3)}</span>
                  <strong>{hora(e.inicio)}</strong>
                </span>
                <span className="agenda-titulo">
                  <strong>{e.titulo}</strong>
                  <span>
                    {agoraMesmo && e.inicio > agora
                      ? `começa em ${Math.max(1, Math.round((e.inicio - agora) / 60_000))} min`
                      : agoraMesmo
                        ? 'agora'
                        : minutos(e.fim - e.inicio)}
                    {e.link ? ` · ${hostDo(e.link)}` : ''}
                  </span>
                  {!e.reuniaoId && e.participantes.length > 1 && <AntesDaReuniao ws={ws} eventoId={e.id} />}
                </span>
                <Rostos pessoas={e.participantes} />
                {e.reuniaoId ? (
                  <Botao pequeno onClick={() => vai(`/w/${ws}/reunioes/${e.reuniaoId}`)}>
                    Abrir notas
                  </Botao>
                ) : (
                  !gravando && (
                    <Botao
                      pequeno
                      tipo={agoraMesmo ? 'principal' : 'secundario'}
                      icone="mic"
                      onClick={() => (e.link ? entraEGrava(e, grava) : void grava(e))}
                    >
                      {e.link ? 'Entrar e gravar' : 'Gravar'}
                    </Botao>
                  )
                )}
              </li>
            )
          })}
        </ul>
      )}
      <p className="agenda-conta">
        {a.email || 'Google Agenda'} ·{' '}
        <button
          type="button"
          className="link-botao"
          onClick={() =>
            api.desligaAgenda(ws).then(
              () => setA({ ...a, conectada: false, email: null, eventos: [] }),
              () => avisa('Não deu para desligar. Tente de novo.', { erro: true }),
            )
          }
        >
          Desligar
        </button>
      </p>
    </section>
  )
}

const FONTE: Record<SituacaoFonte, string> = {
  ouvindo: 'ouvindo',
  religando: 'voltando',
  'sem-som': 'sem som',
  recusado: 'sem permissão',
  parou: 'parou',
  desligado: 'não disponível',
}

const ponte = () =>
  (
    window as {
      brotoApp?: { plataforma?: string; computador?: { abreAjustesDoSistema?: (id: string) => unknown } }
    }
  ).brotoApp

export const noMac = () => noAppDoComputador() && ponte()?.plataforma === 'darwin'

export const abreAjustesDoSom = () => void ponte()?.computador?.abreAjustesDoSistema?.('audio')

export const religa = async () => {
  if (!(await religaSomDaChamada()))
    avisa('O som do computador não voltou. Confira as permissões e tente de novo.', { erro: true })
}

export function dicaDoSomDaChamada(s: SituacaoFonte): string {
  if (s === 'parou') return 'O som do computador parou: daqui em diante só a sua voz entra.'
  if (s === 'religando')
    return 'O som do computador está voltando (a saída de som mudou). A gravação segue; o intervalo fica em silêncio.'
  const comeco = `Chamada ${FONTE[s]}: só a sua voz entra.`
  if (noMac())
    return `${comeco} Ative o broto.chat em Ajustes do Sistema › Privacidade e Segurança › Gravação de Áudio do Sistema. A gravação volta a ouvir os outros sozinha assim que o Mac deixar.`
  if (noAppDoComputador())
    return `${comeco} Confira se o sistema deixa o broto.chat gravar o áudio do computador.`
  return `${comeco} Para ouvir os outros, grave escolhendo a aba da chamada com o áudio.`
}

export function LembreteReuniao({ rota }: { rota: string }) {
  const g = useGravacaoReuniao()
  if (!g || rota === `/reunioes/${g.reuniaoId}`) return null
  return (
    <button
      type="button"
      className="lembrete-reuniao"
      onClick={() => vai(`/w/${g.ws}/reunioes/${g.reuniaoId}`)}
      aria-label={`Gravando reunião, ${relogio(g.decorrido)}. Abrir`}
    >
      <Ondas nivel={Math.max(g.niveis.eu, g.niveis.outros)} />
      {relogio(g.decorrido)}
    </button>
  )
}

export function AvisoReuniaoComecando() {
  const ws = useEstado((e) => e.ws)
  const gravacao = useGravacaoReuniao()
  const [evento, setEvento] = useState<EventoAgenda | null>(null)
  const { abrindo, grava } = useGravar(ws ?? '')
  useAvisos((a) => {
    if (a.tipo === 'reuniao-comecando') setEvento(a.evento)
  })
  useAte(() => setEvento(null), evento ? evento.inicio + 10 * 60_000 : null)
  if (!evento || !ws || gravacao) return null
  const fecha = () => setEvento(null)
  return (
    <div className="aviso-reuniao" role="alert">
      <span className="aviso-reuniao-icone" aria-hidden="true">
        <Icone nome="calendario" tamanho={16} />
      </span>
      <span className="aviso-reuniao-texto">
        <strong>{evento.titulo}</strong>
        <span>
          {evento.inicio > Date.now() ? `começa às ${hora(evento.inicio)}` : 'começou'}
          {evento.participantes.length > 1 ? ` · ${evento.participantes.length} pessoas` : ''}
        </span>
      </span>
      <span className="espaco" />
      {evento.link && (
        <Botao
          pequeno
          tipo="principal"
          icone="mic"
          disabled={abrindo}
          onClick={() => {
            fecha()
            entraEGrava(evento, grava)
          }}
        >
          Entrar e gravar
        </Botao>
      )}
      <Botao
        pequeno
        tipo={evento.link ? 'secundario' : 'principal'}
        icone={evento.link ? undefined : 'mic'}
        disabled={abrindo}
        onClick={() => {
          fecha()
          void grava(evento)
        }}
      >
        {evento.link ? 'Só gravar' : 'Gravar'}
      </Botao>
      <BotaoIcone icone="x" rotulo="Agora não" onClick={fecha} />
    </div>
  )
}
