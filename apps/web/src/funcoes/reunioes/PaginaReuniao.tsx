import {
  type AcaoDeReuniao,
  MODELOS_REUNIAO,
  type ModeloReuniao,
  type ResumoDeReuniao,
  type Reuniao,
  type TrechoReuniao,
} from '@broto/tipos'
import { type ReactNode, useRef, useState } from 'react'
import { api } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { useAvisos } from '../../ganchos/avisos'
import { useCarrega } from '../../ganchos/carga'
import { useAlturaDoTexto, useRolaAte, useSegueOFim } from '../../ganchos/dom'
import { useDepois } from '../../ganchos/tempo'
import { avisa } from '../../primitivas/Avisos'
import { Botao, BotaoIcone, hora, Segmentado } from '../../primitivas/base'
import { Esqueleto, Falha } from '../../primitivas/Estados'
import { relogio } from '../../primitivas/gravador'
import { Icone } from '../../primitivas/Icone'
import { Menu } from '../../primitivas/Menu'
import { Confirma } from '../../primitivas/Modal'
import {
  continuaReuniao,
  type GravacaoReuniao,
  sobraGuardado,
  terminaReuniao,
  useGravacaoReuniao,
} from './gravaReuniao'
import { AcaoNaLinha, CorrigirNome, MudarNotas, VersoesDasNotas } from './NotasExtras'
import { blocosDasNotas } from './notasDaIa'
import {
  abreAjustesDoSom,
  BarraPergunta,
  dia,
  dicaDoSomDaChamada,
  hostDo,
  minutos,
  noMac,
  nomeDe,
  Ondas,
  type Pessoa,
  Rostos,
  religa,
} from './Reunioes'

function PilulaGravando({
  g,
  transcricao,
  alternaTranscricao,
}: {
  g: GravacaoReuniao
  transcricao: boolean
  alternaTranscricao: () => void
}) {
  const semChamada = g.fontes.outros !== 'ouvindo'
  return (
    <div className="barra-inferior">
      {(semChamada || g.aviso) && (
        <p className={`pilula-dica ${g.aviso ? 'erro' : ''}`}>
          {g.aviso ?? dicaDoSomDaChamada(g.fontes.outros)}
          {!g.aviso && g.fontes.outros === 'parou' && (
            <button type="button" className="link-botao" onClick={() => void religa()}>
              Religar
            </button>
          )}
          {!g.aviso && g.fontes.outros === 'recusado' && noMac() && (
            <button type="button" className="link-botao" onClick={() => abreAjustesDoSom()}>
              Abrir os Ajustes
            </button>
          )}
        </p>
      )}
      <div className="pilula-gravando">
        <button
          type="button"
          className={`pilula-som ${transcricao ? 'sel' : ''}`}
          aria-pressed={transcricao}
          aria-label={transcricao ? 'Esconder a transcrição' : 'Ver a transcrição ao vivo'}
          title="Transcrição ao vivo"
          onClick={alternaTranscricao}
        >
          <Ondas nivel={Math.max(g.niveis.eu, g.niveis.outros)} />
          <span className="pilula-tempo">{relogio(g.decorrido)}</span>
        </button>
        {g.pendentes > 0 && <span className="pilula-pendentes">transcrevendo…</span>}
        <button
          type="button"
          className="pilula-terminar"
          disabled={g.terminando}
          onClick={() => void terminaReuniao()}
        >
          {g.terminando ? 'Terminando…' : 'Terminar'}
        </button>
      </div>
    </div>
  )
}

function PainelTranscricao({
  trechos,
  nome,
  aoVivo,
  foco,
  fecha,
}: {
  trechos: TrechoReuniao[]
  nome: string
  aoVivo: boolean
  foco?: string | null
  fecha: () => void
}) {
  const lista = useRef<HTMLDivElement>(null)
  const total = trechos.length
  useRolaAte(
    () => (foco ? lista.current?.querySelector(`[data-trecho="${CSS.escape(foco)}"]`) : null),
    [foco],
    {
      block: 'center',
    },
  )
  useSegueOFim(lista, total)
  return (
    <aside className="painel-transcricao" aria-label="Transcrição">
      <header>
        <strong>Transcrição</strong>
        {aoVivo && (
          <span className="ao-vivo">
            <span className="ponto-gravando" aria-hidden="true" /> ao vivo
          </span>
        )}
        <span className="espaco" />
        <BotaoIcone icone="x" rotulo="Fechar a transcrição" onClick={fecha} />
      </header>
      <div className="falas" ref={lista}>
        {!total ? (
          <p className="falas-vazio">
            {aoVivo ? 'Ouvindo… cada fala aparece aqui depois de uma pausa.' : 'Nada foi transcrito.'}
          </p>
        ) : (
          trechos.map((t, i) => {
            const antes = trechos[i - 1]
            const novo = !antes || antes.quem !== t.quem || t.inicioMs - antes.fimMs > 60_000
            return (
              <div
                key={t.id}
                data-trecho={t.id}
                className={`fala ${t.quem} ${novo || foco === t.id ? 'nova' : ''} ${foco === t.id ? 'em-foco' : ''}`}
              >
                {(novo || foco === t.id) && (
                  <span className="fala-quem">
                    {t.quem === 'eu' ? nome : 'Outros'} · {relogio(t.inicioMs)}
                  </span>
                )}
                <p>{t.texto}</p>
              </div>
            )
          })
        )}
      </div>
    </aside>
  )
}

function Notas({ ws, r, gravando }: { ws: string; r: Reuniao; gravando: boolean }) {
  const [texto, setTexto] = useState(r.notas)
  const salvo = useRef(r.notas)
  const ref = useRef<HTMLTextAreaElement>(null)
  useDepois(
    () => {
      if (texto === salvo.current) return
      salvo.current = texto
      api
        .mudaReuniao(ws, r.id, { notas: texto })
        .catch(() => avisa('As notas não salvaram. Tente de novo.', { erro: true }))
    },
    800,
    [texto, ws, r.id],
  )
  useAlturaDoTexto(ref, texto.split('\n').length)
  return (
    <textarea
      ref={ref}
      className="folha"
      value={texto}
      onChange={(e) => setTexto(e.target.value)}
      placeholder={
        gravando
          ? 'Escreva o que importa para você. A IA completa o resto com a transcrição.'
          : 'Suas notas desta reunião.'
      }
      aria-label="Suas notas"
    />
  )
}

const comNegrito = (t: string) => {
  const pedacos: ReactNode[] = []
  let de = 0
  for (const p of t.split(/(\*\*[^*]+\*\*)/g)) {
    pedacos.push(
      p.startsWith('**') && p.endsWith('**') ? (
        <strong key={de}>{p.slice(2, -2)}</strong>
      ) : (
        p.replace(/[*_`]/g, '')
      ),
    )
    de += p.length
  }
  return pedacos
}

function NotasDaIa({
  r,
  trechos,
  nome,
  abreFonte,
  acao,
}: {
  r: Reuniao
  trechos: TrechoReuniao[]
  nome: string
  abreFonte: (t: TrechoReuniao) => void
  acao: (texto: string, parte: 'caixa' | 'depois') => ReactNode
}) {
  const blocos = blocosDasNotas(r.resumo ?? '', r.notas, trechos)
  return (
    <article className="notas-ia">
      {blocos.map((b) =>
        b.tipo === 'titulo' ? (
          <h3 key={b.linha}>{b.texto}</h3>
        ) : (
          <div
            key={b.linha}
            className={`linha-nota ${b.tipo} ${b.origem}`}
            style={{ paddingLeft: b.tipo === 'item' ? 18 + b.nivel * 18 : 0 }}
          >
            {b.tipo === 'item' &&
              ((b.tarefa !== null && acao(b.texto, 'caixa')) || (
                <span className="marcador" aria-hidden="true">
                  {b.tarefa === null ? (b.nivel ? '–' : '•') : b.tarefa ? '☑' : '☐'}
                </span>
              ))}
            <span>{comNegrito(b.texto)}</span>
            {b.fonte && (
              <button
                type="button"
                className={`ver-fonte ${b.citada ? 'citada' : ''}`}
                aria-label={`Ver na transcrição: ${relogio(b.fonte.inicioMs)}`}
                onClick={() => b.fonte && abreFonte(b.fonte)}
              >
                {b.citada ? relogio(b.fonte.inicioMs) : <Icone nome="conversa" tamanho={12} />}
              </button>
            )}
            {b.fonte && (
              <span className="fonte-da-linha" role="tooltip">
                <span className="fala-quem">
                  {b.fonte.quem === 'eu' ? nome : 'Outros'} · {relogio(b.fonte.inicioMs)}
                </span>
                “{b.fonte.texto}”
              </span>
            )}
            {b.tipo === 'item' && b.tarefa !== null && acao(b.texto, 'depois')}
          </div>
        ),
      )}
    </article>
  )
}

export function PaginaReuniao({ id }: { id: string }) {
  const ws = useEstado((e) => e.ws) as string
  const nome = useEstado((e) => e.conta?.pessoa?.nome?.split(' ')[0] ?? 'Você')
  const conversas = useEstado((e) => e.painel?.conversas)
  const gravacao = useGravacaoReuniao()
  const [r, setR] = useState<Reuniao | null>(null)
  const [trechos, setTrechos] = useState<TrechoReuniao[]>([])
  const [falhou, setFalhou] = useState(false)
  const [vista, setVista] = useState<'ia' | 'minhas'>('ia')
  const [editando, setEditando] = useState<string | null>(null)
  const [apagando, setApagando] = useState(false)
  const [titulo, setTitulo] = useState('')
  const [transcricao, setTranscricao] = useState(false)
  const [refazendo, setRefazendo] = useState(false)
  const [acoes, setAcoes] = useState<AcaoDeReuniao[]>([])
  const [resumos, setResumos] = useState<ResumoDeReuniao[]>([])
  const [corrigindo, setCorrigindo] = useState(false)
  const [foco, setFoco] = useState<string | null>(null)

  useCarrega(
    () =>
      api
        .reuniao(ws, id)
        .then((d) => {
          setR(d.reuniao)
          setTitulo(d.reuniao.titulo)
          setTrechos(d.trechos)
          setAcoes(d.acoes ?? [])
          setResumos(d.resumos ?? [])
        })
        .catch(() => setFalhou(true)),
    [ws, id],
  )
  useAvisos((a) => {
    if (a.tipo === 'reuniao' && a.reuniao.id === id) {
      if (a.removida) return vai(`/w/${ws}/reunioes`)
      setR(a.reuniao)
      if (a.reuniao.estado === 'pronta')
        api.reuniao(ws, id).then(
          (d) => {
            setAcoes(d.acoes ?? [])
            setResumos(d.resumos ?? [])
          },
          () => {},
        )
      setTitulo((t) => (document.activeElement?.classList.contains('reuniao-titulo') ? t : a.reuniao.titulo))
    }
    if (a.tipo === 'reuniao-transcricao' && a.reuniaoId === id) {
      setRefazendo(false)
      if (a.trechos) {
        setTrechos(a.trechos)
        avisa('Transcrição refeita. Para as notas usarem a nova, refaça as notas.')
      } else avisa(a.motivo ?? 'A transcrição antiga ficou.', { erro: true })
    }
    if (a.tipo === 'reuniao-trecho' && a.reuniaoId === id)
      setTrechos((ts) =>
        a.removido
          ? ts.filter((t) => t.id !== a.trecho.id)
          : ts.some((t) => t.id === a.trecho.id)
            ? ts
            : [...ts, a.trecho].sort((x, y) => x.inicioMs - y.inicioMs),
      )
  })

  if (falhou)
    return (
      <Falha
        titulo="Reunião não encontrada"
        texto="Ela pode ter sido apagada."
        aoTentar={() => vai(`/w/${ws}/reunioes`)}
      />
    )
  if (!r) return <Esqueleto linhas={6} />

  const aqui = gravacao?.reuniaoId === r.id ? gravacao : null
  const gravando = r.estado === 'gravando'
  const salvaTitulo = () => {
    const t = titulo.trim()
    if (!t || t === r.titulo) return setTitulo(r.titulo)
    api.mudaReuniao(ws, r.id, { titulo: t }).then(setR, () => avisa('O título não salvou.', { erro: true }))
  }
  const refaz = (modelo?: ModeloReuniao) =>
    api.resumeReuniao(ws, r.id, modelo).then(setR, (e) => avisa((e as Error).message, { erro: true }))
  const textoParaFora = `**${r.titulo}**\n\n${r.resumo ?? r.notas}`
  const destinos = [...(conversas ?? [])]
    .filter((c) => !c.arquivada)
    .sort((a, b) => (b.ultimaEm ?? 0) - (a.ultimaEm ?? 0))
    .slice(0, 10)
  const participantes = r.evento?.participantes ?? []
  const modelo = MODELOS_REUNIAO.find((m) => m.id === r.modelo) ?? MODELOS_REUNIAO[0]

  return (
    <div className={`pagina pagina-reuniao ${transcricao ? 'com-painel' : ''}`}>
      <div className="folha-coluna">
        <nav className="folha-topo">
          <button type="button" className="link-botao" onClick={() => vai(`/w/${ws}/reunioes`)}>
            ‹ Reuniões
          </button>
          <span className="espaco" />
          {!gravando && (r.resumo || r.notas) && (
            <Menu
              rotulo="Enviar as notas"
              icone="enviar"
              itens={[
                {
                  rotulo: 'Copiar as notas',
                  icone: 'copiar',
                  faz: () =>
                    void navigator.clipboard.writeText(`# ${r.titulo}\n\n${r.resumo ?? r.notas}`).then(
                      () => avisa('Notas copiadas.'),
                      () => avisa('Não deu para copiar.', { erro: true }),
                    ),
                },
                ...destinos.map((c, i) => ({
                  rotulo: c.tipo === 'canal' ? `Enviar para #${c.nome}` : `Enviar para ${c.nome}`,
                  icone: c.tipo === 'canal' ? 'hash' : 'conversa',
                  separa: i === 0,
                  faz: () =>
                    void api.envia(ws, c.id, textoParaFora).then(
                      () => avisa(`Notas enviadas para ${c.tipo === 'canal' ? '#' : ''}${c.nome}.`),
                      (e) => avisa((e as Error).message, { erro: true }),
                    ),
                })),
              ]}
            />
          )}
          {!aqui && (
            <Menu
              rotulo="Mais"
              itens={[
                ...(r.estado !== 'gravando'
                  ? [
                      {
                        rotulo: refazendo ? 'Refazendo a transcrição…' : 'Refazer a transcrição',
                        icone: 'reiniciar',
                        faz: () => {
                          if (refazendo) return
                          setRefazendo(true)
                          api.retranscreveReuniao(ws, r.id).then(
                            () => avisa('Refazendo a transcrição com o áudio guardado.'),
                            (e) => {
                              setRefazendo(false)
                              avisa((e as Error).message, { erro: true })
                            },
                          )
                        },
                      },
                    ]
                  : []),
                ...(r.estado !== 'gravando'
                  ? [{ rotulo: 'Corrigir um nome', icone: 'lapis', faz: () => setCorrigindo(true) }]
                  : []),
                {
                  rotulo: 'Apagar a reunião',
                  icone: 'lixo',
                  perigo: true,
                  separa: r.estado !== 'gravando',
                  faz: () => setApagando(true),
                },
              ]}
            />
          )}
        </nav>

        <input
          className="reuniao-titulo"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          onBlur={salvaTitulo}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          aria-label="Título da reunião"
          maxLength={200}
        />
        <div className="reuniao-meta">
          <span className="meta-chip">
            <Icone nome="calendario" tamanho={13} />
            {dia(r.inicio)}, {hora(r.inicio)}
            {r.fim ? ` · ${minutos(r.fim - r.inicio)}` : ''}
          </span>
          {participantes.length > 0 && (
            <span className="meta-chip">
              <Rostos pessoas={participantes} max={4} />
              {participantes.length <= 2
                ? participantes.map(nomeDe).join(' e ')
                : `${nomeDe(participantes[0] as Pessoa)} e mais ${participantes.length - 1}`}
            </span>
          )}
          {r.evento?.link && (
            <a className="meta-chip" href={r.evento.link} target="_blank" rel="noopener noreferrer">
              <Icone nome="link" tamanho={13} />
              {hostDo(r.evento.link)}
            </a>
          )}
        </div>

        {gravando ? (
          <>
            {!aqui && (
              <div className="reuniao-parada">
                <span>Esta reunião ficou aberta, mas não está gravando aqui.</span>
                <Botao
                  pequeno
                  icone="mic"
                  disabled={Boolean(gravacao)}
                  onClick={() =>
                    continuaReuniao(ws, r).catch((e) => avisa((e as Error).message, { erro: true }))
                  }
                >
                  Continuar gravando
                </Botao>
                <Botao
                  pequeno
                  onClick={async () => {
                    if (await sobraGuardado(r.id)) return
                    api
                      .terminaReuniao(ws, r.id)
                      .then(setR, (e) => avisa((e as Error).message, { erro: true }))
                  }}
                >
                  Terminar e escrever as notas
                </Botao>
              </div>
            )}
            <Notas ws={ws} r={r} gravando />
          </>
        ) : (
          <>
            <div className="vista-notas">
              <Segmentado
                rotulo="Que notas ver"
                valor={vista}
                muda={setVista}
                opcoes={[
                  { valor: 'ia', texto: 'Notas da IA' },
                  { valor: 'minhas', texto: 'Minhas notas' },
                ]}
              />
              <span className="espaco" />
              {vista === 'ia' && r.estado !== 'resumindo' && editando === null && (
                <>
                  <Menu
                    rotulo="Modelo das notas"
                    gatilho={
                      <span className="modelo-gatilho">
                        {modelo?.nome} <Icone nome="baixo" tamanho={12} />
                      </span>
                    }
                    itens={MODELOS_REUNIAO.map((m) => ({
                      rotulo: m.id === r.modelo ? `${m.nome} ✓` : m.nome,
                      faz: () => void refaz(m.id),
                    }))}
                  />
                  {r.resumo && (
                    <BotaoIcone
                      icone="lapis"
                      rotulo="Editar as notas da IA"
                      onClick={() => setEditando(r.resumo ?? '')}
                    />
                  )}
                  <BotaoIcone
                    icone="reiniciar"
                    rotulo="Escrever de novo com as notas de agora"
                    onClick={() => void refaz()}
                  />
                </>
              )}
            </div>
            {vista === 'minhas' ? (
              <Notas ws={ws} r={r} gravando={false} />
            ) : r.estado === 'resumindo' ? (
              <div className="escrevendo" role="status">
                <span className="girando pequeno" aria-hidden="true" />
                Escrevendo as notas com o que você anotou e a transcrição…
              </div>
            ) : editando !== null ? (
              <div className="editando-notas">
                <textarea
                  className="folha moldura"
                  value={editando}
                  onChange={(e) => setEditando(e.target.value)}
                  aria-label="Notas da IA"
                />
                <div className="linha">
                  <Botao
                    tipo="principal"
                    pequeno
                    onClick={() =>
                      api.mudaReuniao(ws, r.id, { resumo: editando }).then((n) => {
                        setR(n)
                        setEditando(null)
                      })
                    }
                  >
                    Salvar
                  </Botao>
                  <Botao pequeno onClick={() => setEditando(null)}>
                    Cancelar
                  </Botao>
                </div>
              </div>
            ) : (
              <>
                {r.estado === 'falhou' && (
                  <div className="reuniao-parada">
                    <span>{r.erro ?? 'As notas da IA não saíram.'}</span>
                    <Botao pequeno onClick={() => void refaz()}>
                      Tentar de novo
                    </Botao>
                  </div>
                )}
                {r.resumo && (
                  <NotasDaIa
                    r={r}
                    trechos={trechos}
                    nome={nome}
                    abreFonte={(t) => {
                      setTranscricao(true)
                      setFoco(t.id)
                    }}
                    acao={(texto, parte) => {
                      const a = acoes.find((x) => texto.includes(x.texto))
                      return a ? (
                        <AcaoNaLinha
                          ws={ws}
                          a={a}
                          parte={parte}
                          aoMudar={(n) => setAcoes((l) => l.map((x) => (x.id === n.id ? n : x)))}
                        />
                      ) : null
                    }}
                  />
                )}
                <VersoesDasNotas
                  resumos={resumos}
                  r={r}
                  aoUsar={(v) =>
                    api
                      .mudaReuniao(ws, r.id, { resumo: v.texto })
                      .then(setR, (e) => avisa((e as Error).message, { erro: true }))
                  }
                />
                <MudarNotas
                  ws={ws}
                  r={r}
                  aoAplicar={(t) =>
                    api.mudaReuniao(ws, r.id, { resumo: t }).then(
                      (n) => {
                        setR(n)
                        avisa('Notas atualizadas.')
                      },
                      (e) => avisa((e as Error).message, { erro: true }),
                    )
                  }
                />
              </>
            )}
          </>
        )}

        {aqui ? (
          <PilulaGravando
            g={aqui}
            transcricao={transcricao}
            alternaTranscricao={() => setTranscricao((v) => !v)}
          />
        ) : (
          !gravando && (
            <BarraPergunta
              ws={ws}
              reuniaoId={r.id}
              placeholder="Pergunte sobre esta reunião"
              sugestoes={['Liste as tarefas', 'Escreva o e-mail de retorno', 'O que ficou em aberto?']}
              antes={
                <button
                  type="button"
                  className={`pilula-som ${transcricao ? 'sel' : ''}`}
                  aria-pressed={transcricao}
                  aria-label={transcricao ? 'Esconder a transcrição' : 'Ver a transcrição'}
                  title="Transcrição"
                  onClick={() => setTranscricao((v) => !v)}
                >
                  <Ondas nivel={0.5} />
                </button>
              }
            />
          )
        )}
      </div>
      {transcricao && (
        <PainelTranscricao
          trechos={trechos}
          nome={nome}
          aoVivo={gravando}
          foco={foco}
          fecha={() => {
            setTranscricao(false)
            setFoco(null)
          }}
        />
      )}
      {corrigindo && (
        <CorrigirNome
          ws={ws}
          r={r}
          fecha={() => setCorrigindo(false)}
          aoCorrigir={(d) => {
            setR(d.reuniao)
            setTrechos(d.trechos)
          }}
        />
      )}
      {apagando && (
        <Confirma
          titulo="Apagar a reunião?"
          texto="A transcrição, as suas notas e as da IA somem de vez."
          acao="Apagar"
          fecha={() => setApagando(false)}
          confirma={async () => {
            await api.apagaReuniao(ws, r.id)
            vai(`/w/${ws}/reunioes`)
          }}
        />
      )}
    </div>
  )
}
