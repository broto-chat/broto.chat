import type { Delivery, InboxItem, Run } from '@broto/types'
import { screenLocale } from '@broto/types'
import { useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api, type Start as DadosDoInicio, decisionError, type RoutineDetail } from '../../cliente/api'
import { go } from '../../cliente/route'
import { reload, useEstado } from '../../cliente/store'
import { FormSecret } from '../../comum/Cards'
import { DictateButton } from '../../comum/DictateButton'
import { currentLanguage, useT } from '../../comum/i18n'
import { IN_INBOX } from '../../comum/inboxCount'
import { useCarrega } from '../../ganchos/carga'
import { useEvento } from '../../ganchos/evento'
import { usePreferencia } from '../../ganchos/preferencia'
import { useQuandoMuda } from '../../ganchos/quandoMuda'
import { BotaoAprovar, type ComoAprovou } from '../../primitivas/BotaoAprovar'
import { Broto } from '../../primitivas/Broto'
import { duracao, hora, iniciais } from '../../primitivas/base'
import { Escolha } from '../../primitivas/Escolha'
import { Icone } from '../../primitivas/Icone'
import { Menu } from '../../primitivas/Menu'
import { opcoesAgentes } from '../../primitivas/opcoes'
import { AGORA_A_VISTA, agoraAVista } from './agora'
import { agrupaFalhas, type ItemAgrupado } from './caixaAgrupa'
import { aprovacaoDe, digitando, frase, useCaixa } from './itens'
import { Petalas } from './Petalas'
import { PrimeiroUso } from './PrimeiroUso'
import { createShortcut } from './shortcut'
import { curto, ha } from './tempo'

const DIA = 86_400_000

export function Inicio() {
  const { t, plural } = useT()
  const { ws, caixa, aprovacoes, abre } = useCaixa()
  const conta = useEstado((e) => e.conta)
  const painel = useEstado((e) => e.painel)
  const execucoes = useEstado((e) => e.execucoes)
  const [dados, setDados] = useState<DadosDoInicio | null>(null)
  const [fora, setFora] = useState(0)

  useCarrega(
    (vivo) =>
      api
        .inicio(ws)
        .then((d) => vivo() && setDados(d))
        .catch(() => {}),
    [ws, caixa],
  )
  useCarrega(
    (vivo) => {
      let aparelho = ''
      try {
        aparelho = localStorage.getItem('broto:dispositivo') ?? ''
      } catch {}
      if (!aparelho) return
      return api
        .resumo(ws, aparelho)
        .then((r) => vivo() && r.mostrar && setFora(r.fora))
        .catch(() => {})
    },
    [ws],
  )

  const [primeiroUso, setPrimeiroUso] = usePreferencia<'novo' | 'aberto' | 'fechado'>(
    `primeiro-uso:${ws}`,
    'novo',
  )
  const pronto = {
    ia: Boolean(painel?.agentes.some((a) => a.provedor !== 'demo')),
    agente: (painel?.agentes.length ?? 0) > 1,
  }
  const semTime = Boolean(painel?.permissoes.includes('chaves.ia')) && !pronto.ia && !pronto.agente
  useCarrega(() => {
    if (primeiroUso === 'novo' && semTime) setPrimeiroUso('aberto')
  }, [primeiroUso, semTime])

  const itens = useMemo(() => agrupaFalhas((caixa?.itens ?? []).filter(IN_INBOX)), [caixa])
  if (!caixa) return <div className="pagina carregando" />

  const pede = itens.filter((i) => i.pendente)
  const semConta = itens.find((i) => i.semConta)
  const hoje = new Date().setHours(0, 0, 0, 0)
  const desde = fora >= 3_600_000 ? Date.now() - fora : hoje
  const rotinasFalhas = (dados?.rotinas ?? []).filter(
    (r) => r.ultimoEstado === 'failed' && (r.ultimaEm ?? 0) >= desde,
  ).length
  const prontas = (dados?.entregas ?? []).filter((e) => e.criadoEm >= desde).length
  const partes = [
    pede.length ? plural('inbox.home.waiting', pede.length) : '',
    rotinasFalhas ? plural('inbox.home.routinesFailed', rotinasFalhas) : '',
    prontas ? plural('inbox.home.ready', prontas) : '',
  ].filter(Boolean)
  const horas = Math.floor(fora / 3_600_000)
  const resumo = [
    horas >= 1 ? t('inbox.home.away', { n: horas }) : '',
    partes.length
      ? `${new Intl.ListFormat(screenLocale(), { type: 'conjunction' }).format(partes)}.`
      : t('inbox.allCaughtUp'),
  ]
    .filter(Boolean)
    .join(' ')
  const primeiro = conta?.pessoa?.nome.split(' ')[0]
  const h = new Date().getHours()
  const saudacao =
    h < 12
      ? t('inbox.greeting.morning')
      : h < 18
        ? t('inbox.greeting.afternoon')
        : t('inbox.greeting.evening')
  const principal =
    painel?.agentes.find((a) => a.id === painel.workspace.ajustes.principalId) ?? painel?.agentes[0]
  const ativas = Object.values(execucoes).filter((e) => e.estado === 'running' || e.estado === 'queued')

  const segue = async (passo: number) => {
    if (passo === 2) return go(`/w/${ws}/ajustes/ia`)
    if (passo === 3) return go(`/w/${ws}/novo`)
    if (!principal) return
    setPrimeiroUso('fechado')
    const c =
      painel?.conversas.find((x) => x.agenteId === principal.id) ?? (await api.conversaCom(ws, principal.id))
    go(`/w/${ws}/c/${c.id}`)
  }

  return (
    <div className="pagina ini">
      {primeiroUso === 'aberto' &&
        principal &&
        painel &&
        createPortal(
          <PrimeiroUso
            workspace={painel.workspace.nome}
            mascote={{ nome: principal.nome, cor: principal.cor, agenteId: principal.id }}
            pronto={pronto}
            segue={segue}
            depois={() => setPrimeiroUso('fechado')}
          />,
          document.body,
        )}
      <div className="ini-coluna">
        <div className="ini-cabeca">
          <Petalas passo={56} />
          <header className="ini-saudacao">
            {principal && (
              <span className="ini-mascote">
                <Broto cor={principal.cor} estado="idle" agenteId={principal.id} tamanho={76} seguir />
              </span>
            )}
            <div>
              <h1>
                {saudacao}
                {primeiro ? `, ${primeiro}` : ''}
              </h1>
              <p>{resumo}</p>
            </div>
          </header>
          <PedidoRapido />
        </div>
        <AvisoDoLimite />
        {semConta && (
          <output className="aviso-limite perto">
            <Icone nome="aviso" tamanho={16} />
            <span>
              <strong>{semConta.titulo}</strong> {semConta.texto}
            </span>
            <button type="button" className="link-botao" onClick={() => abre(semConta)}>
              {t('inbox.connectAi')}
            </button>
          </output>
        )}
        {pede.length > 0 && <PrecisaDeVoce itens={pede} aprovacoes={aprovacoes} abre={abre} />}
        <div className="ini-dupla">
          <TrabalhandoAgora ativas={ativas} />
          <Hoje rotinas={dados?.rotinas ?? []} />
        </div>
        {(dados?.entregas.length ?? 0) > 0 && <Entregas entregas={(dados as DadosDoInicio).entregas} />}
      </div>
    </div>
  )
}

function PrecisaDeVoce({
  itens,
  aprovacoes,
  abre,
}: {
  itens: ItemAgrupado[]
  aprovacoes: ReturnType<typeof useCaixa>['aprovacoes']
  abre: (i: InboxItem) => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const primeira = itens.find((i) => aprovacaoDe(i, aprovacoes))
  return (
    <section className="ini-secao" aria-label={t('inbox.filter.asks')}>
      <div className="ini-titulo pede">
        <h2>{t('inbox.home.needs', { n: itens.length })}</h2>
        <button type="button" className="ini-link" onClick={() => go(`/w/${ws}/caixa`)}>
          {t('inbox.home.openInbox')}
        </button>
      </div>
      <ul className="ini-pede">
        {itens.map((i) => {
          const ag = agentes.find((a) => a.id === i.agenteId)
          const ap = aprovacaoDe(i, aprovacoes)
          const detalhe = i.tipo === 'pergunta' || i.tipo === 'enquete' ? i.onde : i.texto
          return (
            <li key={i.chave}>
              <span className="ini-quem">
                {ag ? (
                  <Broto
                    cor={ag.cor}
                    estado={ag.estado}
                    expressao={ag.expressao}
                    agenteId={ag.id}
                    tamanho={40}
                  />
                ) : (
                  <span className="avatar-pessoa">{iniciais(i.autor)}</span>
                )}
              </span>
              <button type="button" className="ini-textos" onClick={() => abre(i)}>
                <span className="ini-item-titulo">{i.titulo}</span>
                <span className="ini-item-sub">
                  {[`${i.autor} ${frase(i, ap)}`, detalhe, ha(i.em)].filter(Boolean).join(' · ')}
                </span>
              </button>
              <span className="ini-acoes">
                {ap && ap.ferramenta !== 'perguntar' && ap.ferramenta !== 'pedir_ajuda_na_tela' ? (
                  <Aprovar id={ap.id} teclado={i === primeira} />
                ) : (
                  <button type="button" className="cxa-botao neutro" onClick={() => abre(i)}>
                    {i.tipo === 'proposta'
                      ? t('inbox.seeProposal')
                      : i.tipo === 'pergunta' || i.tipo === 'enquete' || ap
                        ? t('inbox.reply')
                        : t('inbox.review')}
                  </button>
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function Aprovar({ id, teclado, sempre }: { id: string; teclado?: boolean; sempre?: boolean }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const ap = useEstado((e) => e.painel?.aprovacoes.find((a) => a.id === id))
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const decide = async (
    d: 'approved' | 'declined',
    como?: ComoAprovou,
    paraSempre = false,
    resto = false,
  ) => {
    setOcupado(true)
    setErro('')
    try {
      await api.decide(ws, id, d, paraSempre, como, ap?.versao, resto)
    } catch (e) {
      setErro(decisionError(e, () => reload().catch(() => {})))
    } finally {
      setOcupado(false)
    }
  }
  const cofre = ap?.ferramenta === 'cofre_pedir'
  const [shortcut] = useState(() => createShortcut())
  const target = teclado && ap && !cofre ? `${ap.id}:${ap.versao}` : null
  useQuandoMuda([target], () => shortcut.aim(target))
  useEvento(
    'janela',
    'keydown',
    (e) => {
      if (digitando(e) || ocupado || !ap) return
      const decision = shortcut.decision(e, Boolean(ap.irreversivel))
      if (decision) decide(decision, decision === 'approved' ? { metodo: 'tap' } : undefined)
    },
    { ligado: target !== null },
  )
  if (ap && cofre) return <FormSecret aprovacao={ap} compacto />
  const recusar = (
    <button type="button" className="cxa-botao recusar" disabled={ocupado} onClick={() => decide('declined')}>
      {teclado && (
        <span className="tecla" aria-hidden="true">
          R
        </span>
      )}
      {t('inbox.decline')}
    </button>
  )
  const aprovar = (
    <BotaoAprovar
      pequeno
      className="cxa-aprovar"
      atalho={teclado ? 'A' : undefined}
      irreversivel={ap?.irreversivel}
      disabled={ocupado}
      onAprova={(como) => decide('approved', como)}
    />
  )
  return (
    <span className="cxa-decisao">
      {sempre ? aprovar : recusar}
      {sempre ? recusar : aprovar}
      {sempre && ap?.liberavel && !ap.irreversivel && (
        <span className="cxa-sempre">
          <button
            type="button"
            className="cxa-botao fantasma"
            disabled={ocupado}
            title={t('inbox.preview.approveRestHint')}
            onClick={() => decide('approved', undefined, false, true)}
          >
            {t('inbox.preview.approveRest')}
          </button>
          <button
            type="button"
            className="cxa-botao fantasma"
            disabled={ocupado}
            title={t('inbox.preview.alwaysHint')}
            onClick={() => decide('approved', undefined, true)}
          >
            {t('inbox.preview.always')}
          </button>
        </span>
      )}
      {erro && (
        <span className="erro-texto pequeno" role="alert">
          {erro}
        </span>
      )}
    </span>
  )
}

function PedidoRapido() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [pedido, setPedido] = useState('')
  const [arquivos, setArquivos] = useState<File[]>([])
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const campoPedido = useRef<HTMLInputElement>(null)
  const campoArquivo = useRef<HTMLInputElement>(null)
  const [para, setPara] = useState<string | null>(null)
  if (!painel) return null
  const agentes = painel.agentes.filter((a) => !a.pausado)
  const principal = agentes.find((a) => a.id === painel.workspace.ajustes.principalId)
  const alvo = agentes.find((a) => a.id === para) ?? principal ?? agentes[0]
  if (!alvo) return null
  const habilidades = painel.habilidades.filter((x) => !x.agenteId)
  const podeEnviar = Boolean(pedido.trim() || arquivos.length) && !enviando
  const envia = async (texto = pedido) => {
    if (!texto.trim() && !arquivos.length) return
    setEnviando(true)
    setErro('')
    try {
      const c =
        painel.conversas.find((x) => x.tipo === 'direct' && x.agenteId === alvo.id) ??
        (await api.conversaCom(ws, alvo.id))
      const anexos = await Promise.all(arquivos.map(async (f) => (await api.anexa(ws, c.id, f)).id))
      await api.envia(ws, c.id, texto.trim(), null, anexos)
      setPedido('')
      setArquivos([])
      go(`/w/${ws}/c/${c.id}`)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setEnviando(false)
    }
  }
  return (
    <div className="ini-pedir">
      <form
        className="ini-campo"
        onSubmit={(e) => {
          e.preventDefault()
          envia()
        }}
      >
        <Menu
          rotulo={t('inbox.ask.add')}
          gatilho={<Icone nome="mais" tamanho={18} />}
          classeBase="ini-mais"
          itens={[
            {
              rotulo: t('inbox.ask.attach'),
              icone: 'arquivo',
              faz: () => campoArquivo.current?.click(),
            },
            ...habilidades.map((x) => ({
              rotulo: x.titulo,
              icone: 'raio',
              faz: () => envia(`/${x.nome}`),
            })),
          ]}
        />
        <input
          ref={campoArquivo}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            const novos = [...(e.target.files ?? [])]
            setArquivos((a) => [...a, ...novos])
            e.target.value = ''
          }}
        />
        <input
          ref={campoPedido}
          className="ini-texto"
          value={pedido}
          onChange={(e) => setPedido(e.target.value)}
          placeholder={t('inbox.ask.placeholder', { nome: alvo.nome })}
          aria-label={t('inbox.ask.label')}
        />
        <span className="ini-agente">
          <Escolha
            rotulo={t('inbox.ask.toWhich')}
            variante="fantasma"
            valor={alvo.id}
            opcoes={opcoesAgentes(agentes)}
            muda={setPara}
          />
        </span>
        <DictateButton ws={ws} campo={campoPedido} texto={pedido} muda={setPedido} />
        <button type="submit" className="ini-enviar" aria-label={t('inbox.send')} disabled={!podeEnviar}>
          <Icone nome="enviar" tamanho={18} />
        </button>
      </form>
      {(arquivos.length > 0 || habilidades.length > 0) && (
        <div className="ini-atalhos">
          {arquivos.map((f, n) => (
            <button
              key={`${f.name}-${f.size}-${f.lastModified}`}
              type="button"
              className="ini-atalho"
              aria-label={t('inbox.ask.remove', { nome: f.name })}
              onClick={() => setArquivos((a) => a.filter((_, i) => i !== n))}
            >
              <Icone nome="arquivo" tamanho={12} /> {f.name} <Icone nome="x" tamanho={11} />
            </button>
          ))}
          {habilidades.slice(0, 3).map((x) => (
            <button
              key={x.id}
              type="button"
              className="ini-atalho"
              onClick={() => envia(`/${x.nome}`)}
              title={x.descricao}
            >
              <Icone nome="raio" tamanho={12} /> {x.titulo}
            </button>
          ))}
        </div>
      )}
      {erro && (
        <p className="erro-texto pequeno" role="alert">
          {erro}
        </p>
      )}
    </div>
  )
}

function TrabalhandoAgora({ ativas }: { ativas: Run[] }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const conversas = useEstado((e) => e.painel?.conversas) ?? []
  const [tudo, setTudo] = useState(false)
  const { lista, escondidas, naFila } = agoraAVista(ativas, tudo)
  const livres = agentes.filter((a) => !a.pausado && !ativas.some((e) => e.agenteId === a.id)).length
  return (
    <section className="ini-secao" aria-label={t('inbox.now.label')}>
      <div className="ini-titulo">
        <h2>{t('inbox.now.label')}</h2>
      </div>
      <div className="ini-agora">
        {lista.map((e) => {
          const a = agentes.find((x) => x.id === e.agenteId)
          if (!a) return null
          const feitos = e.passos.filter((p) => p.estado === 'feito').length
          const passo = Math.min(e.passos.length, feitos + 1)
          const c = e.conversaId ?? conversas.find((x) => x.agenteId === a.id)?.id
          return (
            <div key={e.id} className="ini-agora-item">
              <button
                type="button"
                className="ini-agora-abre"
                onClick={() => c && go(`/w/${ws}/c/${c}${e.threadId ? `/t/${e.threadId}` : ''}`)}
              >
                <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} agenteId={a.id} tamanho={40} />
                <span className="ini-textos">
                  <span className="ini-item-titulo">{e.titulo}</span>
                  <span className="ini-item-sub">
                    {a.nome} ·{' '}
                    {e.estado === 'queued'
                      ? t('inbox.now.queued')
                      : t('inbox.now.since', { tempo: duracao(e.criadoEm) })}
                    {e.passos.length ? ` · ${t('inbox.now.step', { passo, n: e.passos.length })}` : ''}
                  </span>
                  {e.passos.length > 0 && (
                    <span className="ini-barra" aria-hidden="true">
                      <span style={{ width: `${(feitos / e.passos.length) * 100}%` }} />
                    </span>
                  )}
                </span>
              </button>
              <button
                type="button"
                className="cxa-botao fantasma"
                aria-label={t('inbox.now.stopNamed', { titulo: e.titulo })}
                onClick={() => api.para(ws, e.id)}
              >
                {t('inbox.now.stop')}
              </button>
            </div>
          )
        })}
        {!ativas.length && <p className="ini-vazio">{t('inbox.now.nobody')}</p>}
        {(escondidas > 0 || tudo) && ativas.length > AGORA_A_VISTA && (
          <button
            type="button"
            className="ini-agora-rodape"
            aria-expanded={tudo}
            onClick={() => setTudo(!tudo)}
          >
            {tudo
              ? t('inbox.now.less')
              : `${t('inbox.now.more', { n: escondidas })}${naFila ? t('inbox.now.moreQueued', { n: naFila }) : ''}`}
          </button>
        )}
        <button type="button" className="ini-agora-rodape" onClick={() => go(`/w/${ws}/trabalho/operacao`)}>
          <span className="ini-estica">
            {[naFila ? t('inbox.now.inQueue', { n: naFila }) : '', t('inbox.now.free', { n: livres })]
              .filter(Boolean)
              .join(', ')}
          </span>
          {t('inbox.now.operation')}
          <Icone nome="direita" tamanho={14} />
        </button>
      </div>
    </section>
  )
}

function Hoje({ rotinas }: { rotinas: RoutineDetail[] }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const hoje = new Date().setHours(0, 0, 0, 0)
  const linhas = rotinas
    .map((r) => {
      const rodou = (r.ultimaEm ?? 0) >= hoje
      const em = (rodou ? r.ultimaEm : r.proximaEm) ?? 0
      const estado = rodou
        ? r.ultimoEstado === 'failed'
          ? 'failed'
          : r.ultimoEstado === 'running'
            ? 'running'
            : 'done'
        : em >= hoje + DIA
          ? 'tomorrow'
          : 'routine'
      return { r, em, estado } as const
    })
    .filter((x) => x.em)
    .sort((a, b) => a.em - b.em)
    .slice(0, 5)
  return (
    <section className="ini-secao" aria-label={t('inbox.today.label')}>
      <div className="ini-titulo leve">
        <h2>{t('inbox.today.label')}</h2>
      </div>
      <ul className="ini-hoje">
        {linhas.map(({ r, em, estado }) => {
          const a = agentes.find((x) => x.id === r.agenteId)
          return (
            <li key={r.id}>
              <button type="button" onClick={() => go(`/w/${ws}/trabalho/rotinas`)}>
                <span className="ini-hora">{hora(em)}</span>
                <span className={`ini-nome ${estado === 'done' ? 'feito' : ''}`}>{r.nome}</span>
                {a && (
                  <span role="img" aria-label={a.nome} className="ini-mini">
                    <Broto cor={a.cor} estado="idle" agenteId={a.id} tamanho={18} />
                  </span>
                )}
                <span className={`ini-estado ${estado}`}>{t(`inbox.today.${estado}`)}</span>
              </button>
            </li>
          )
        })}
        {!linhas.length && <li className="ini-vazio">{t('inbox.today.empty')}</li>}
      </ul>
    </section>
  )
}

function Entregas({ entregas }: { entregas: Delivery[] }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  return (
    <section className="ini-secao" aria-label={t('inbox.files.label')}>
      <div className="ini-titulo leve">
        <h2>{t('inbox.files.label')}</h2>
        <button type="button" className="ini-link" onClick={() => go(`/w/${ws}/biblioteca/arquivos`)}>
          {t('inbox.files.all')}
        </button>
      </div>
      <div className="ini-entregas">
        {entregas.slice(0, 3).map((e) => (
          <a key={e.id} href={api.urlEntrega(ws, e.id)} target="_blank" rel="noreferrer">
            <span className="ini-formato">{e.formato.toUpperCase()}</span>
            <span className="ini-textos">
              <span className="ini-item-titulo">{e.titulo}</span>
              <span className="ini-item-sub">
                {[agentes.find((a) => a.id === e.agenteId)?.nome, curto(e.criadoEm)]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
          </a>
        ))}
      </div>
    </section>
  )
}

function AvisoDoLimite() {
  const { t } = useT()
  const uso = useEstado((e) => e.painel?.meuUso)
  const ws = useEstado((e) => e.ws) as string
  if (!uso?.limite || uso.gasto < uso.limite * 0.8) return null
  const no = uso.gasto >= uso.limite
  const v = (x: number) =>
    `US$ ${x.toLocaleString(currentLanguage(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  return (
    <output className={`aviso-limite ${no ? 'no' : 'perto'}`}>
      <Icone nome="aviso" tamanho={16} />
      <span>
        <strong>{no ? t('inbox.limit.reached') : t('inbox.limit.near')}</strong>{' '}
        {t('inbox.limit.of', { gasto: v(uso.gasto), limite: v(uso.limite) })}{' '}
        {no
          ? uso.noLimite === 'parar'
            ? t('inbox.limit.stop')
            : t('inbox.limit.goOn')
          : t('inbox.limit.left', { valor: v(uso.limite - uso.gasto) })}
      </span>
      <button type="button" className="link-botao" onClick={() => go(`/w/${ws}/equipe/governanca`)}>
        {t('inbox.limit.view')}
      </button>
    </output>
  )
}
