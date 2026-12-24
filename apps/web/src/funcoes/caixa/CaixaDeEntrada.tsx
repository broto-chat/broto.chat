import type { ItemCaixa } from '@broto/tipos'
import { useMemo, useRef, useState } from 'react'
import { api } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { muda, useEstado, usePode } from '../../cliente/store'
import { DA_CAIXA } from '../../comum/contagemDaCaixa'
import { type Chave, useT } from '../../comum/i18n'
import { AcaoNaCaixa } from '../../comum/PerguntasDeOutroLugar'
import { useDepois } from '../../ganchos/tempo'
import { Broto } from '../../primitivas/Broto'
import { Botao, iniciais, quando, Vazio } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { Aprovar, ICONE, PreviaCaixa, TeclasCaixa } from './Caixa'
import { agrupaFalhas, type ItemAgrupado, levaAContas } from './caixaAgrupa'
import { DetalheDoErro } from './DetalheDoErro'

const FILTROS_CAIXA: [string, Chave, (i: ItemCaixa) => boolean][] = [
  ['tudo', 'inbox.filter.all', () => true],
  ['voce', 'inbox.filter.waiting', (i) => i.pendente],
  ['mencoes', 'inbox.filter.mentions', (i) => i.tipo === 'mencao'],
  ['diretas', 'inbox.filter.directs', (i) => i.tipo === 'direta'],
  ['threads', 'inbox.filter.threads', (i) => i.tipo === 'thread'],
  [
    'problemas',
    'inbox.filter.problems',
    (i) => i.tipo === 'falha' || i.tipo === 'servidor' || i.tipo === 'verificacao',
  ],
]

const DIA = 86_400_000

export function grupoDoDia(em: number, agora = Date.now()): 'hoje' | 'ontem' | 'semana' | 'antes' {
  const hoje = new Date(agora)
  hoje.setHours(0, 0, 0, 0)
  const ini = hoje.getTime()
  if (em >= ini) return 'hoje'
  if (em >= ini - DIA) return 'ontem'
  if (em >= ini - 6 * DIA) return 'semana'
  return 'antes'
}

const NOME_DO_GRUPO = {
  hoje: 'inbox.group.today',
  ontem: 'inbox.group.yesterday',
  semana: 'inbox.group.week',
  antes: 'inbox.group.before',
} as const satisfies Record<string, Chave>

export function CaixaDeEntrada() {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const caixa = useEstado((e) => e.caixa)
  const podeContas = usePode('chaves.ia')
  const fuso = useEstado((e) => e.painel?.workspace.ajustes.fuso)
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const aprovacoes = useEstado((e) => e.painel?.aprovacoes) ?? []
  const [filtro, setFiltro] = useState('tudo')
  const [sel, setSel] = useState<string | null>(null)
  const largo = typeof matchMedia === 'function' && matchMedia('(min-width: 64rem)').matches
  const vistaAoAbrir = useRef<number | null>(null)
  if (caixa && vistaAoAbrir.current === null) vistaAoAbrir.current = caixa.vistaEm

  const carregada = caixa !== null
  useDepois(
    () =>
      api
        .caixaVista(ws)
        .then((c) => muda(() => ({ caixa: c })))
        .catch(() => {}),
    carregada ? 1500 : null,
    [ws],
  )

  const itens = useMemo(() => {
    const f = FILTROS_CAIXA.find(([k]) => k === filtro)?.[2] ?? (() => true)
    return agrupaFalhas((caixa?.itens ?? []).filter(DA_CAIXA).filter(f), { podeContas, fuso })
  }, [caixa, filtro, podeContas, fuso])

  if (!caixa) return <div className="pagina carregando" />

  const vista = vistaAoAbrir.current ?? 0
  const pede = itens.filter((i) => i.pendente)
  const resto = itens.filter((i) => !i.pendente)
  const naoVistosAgora = resto.filter((i) => i.em > vista).length
  const grupos = (['hoje', 'ontem', 'semana', 'antes'] as const)
    .map((g) => ({ g, itens: resto.filter((i) => grupoDoDia(i.em) === g) }))
    .filter((x) => x.itens.length)
  const ordem = [...pede, ...grupos.flatMap((x) => x.itens)]
  const aberto = ordem.find((i) => i.chave === sel) ?? null

  const arquiva = async (chaves: string[]) => {
    if (!chaves.length) return
    muda((e) =>
      e.caixa ? { caixa: { ...e.caixa, itens: e.caixa.itens.filter((i) => !chaves.includes(i.chave)) } } : {},
    )
    const c = await api.caixaArquiva(ws, chaves).catch(() => null)
    if (c) muda(() => ({ caixa: c }))
  }
  const abre = (i: ItemCaixa | ItemAgrupado) => {
    if (levaAContas(i)) return vai(`/w/${ws}/ajustes/ia`)
    const a = i.alvo
    if (a.tela === 'conversa') vai(`/w/${ws}/c/${a.conversaId}${a.threadId ? `/t/${a.threadId}` : ''}`)
    else if (a.tela === 'aprovar') {
      const ap = aprovacoes.find((x) => x.id === a.aprovacaoId)
      vai(`/w/${ws}${ap?.conversaId ? `/c/${ap.conversaId}` : ''}`)
    } else if (a.tela === 'tarefa') vai(`/w/${ws}/trabalho`)
    else if (a.tela === 'entrega') vai(`/w/${ws}/biblioteca/arquivos`)
    else if (a.tela === 'servidor') vai(`/w/${ws}/ajustes/servidor`)
    else if (a.tela === 'operacao') vai(`/w/${ws}/trabalho/operacao`)
    else vai(`/w/${ws}/biblioteca/wiki/${a.paginaId}`)
  }
  const escolhe = (i: ItemAgrupado) => (largo ? setSel(i.chave) : abre(i))

  const linha = (i: ItemAgrupado) => {
    const ag = agentes.find((a) => a.id === i.agenteId)
    const novo = !i.pendente && i.em > vista
    return (
      <li
        key={i.chave}
        className={`caixa-item caixa-${i.tipo} ${i.pendente ? 'caixa-pede' : ''} ${novo ? 'novo' : ''} ${sel === i.chave ? 'sel' : ''}`}
      >
        <span className="caixa-quem">
          {ag ? (
            <Broto cor={ag.cor} estado={ag.estado} expressao={ag.expressao} agenteId={ag.id} tamanho={40} />
          ) : (
            <span className="avatar-pessoa">{iniciais(i.autor)}</span>
          )}
          <span className="caixa-tipo">
            <Icone nome={ICONE[i.tipo]} tamanho={11} />
          </span>
        </span>
        <div className="caixa-miolo">
          <button type="button" className="caixa-textos" onClick={() => escolhe(i)}>
            <span className="caixa-sobre discreto pequeno">
              {i.autor}
              {i.onde ? ` · ${i.onde}` : ''} · {quando(i.em)}
            </span>
            <span className="caixa-titulo">
              {i.titulo}
              {i.vezes > 1 && <span className="discreto"> ×{i.vezes}</span>}
            </span>
            {i.texto && i.tipo !== 'enquete' && <span className="caixa-texto">{i.texto}</span>}
          </button>
          {i.detalhe && <DetalheDoErro texto={i.detalhe} />}
          {i.acao && <AcaoNaCaixa acao={i.acao} />}
        </div>
        <span className="caixa-lado">
          {i.alvo.tela === 'aprovar' ? (
            <Aprovar id={i.alvo.aprovacaoId} />
          ) : levaAContas(i) ? (
            <Botao pequeno tipo="secundario" onClick={() => abre(i)}>
              {i.conta?.rotulo}
            </Botao>
          ) : i.acao ? (
            <Botao pequeno tipo="fantasma" onClick={() => abre(i)}>
              {t('inbox.open')}
            </Botao>
          ) : i.pendente ? (
            <Botao pequeno tipo="secundario" onClick={() => abre(i)}>
              {t('inbox.review')}
            </Botao>
          ) : (
            <button
              type="button"
              className="botao-icone caixa-arquivar"
              aria-label={t('inbox.archive')}
              title={t('inbox.archive')}
              onClick={() => arquiva(i.chaves)}
            >
              <Icone nome="ok" tamanho={15} />
            </button>
          )}
        </span>
      </li>
    )
  }

  const subtitulo = [
    pede.length ? plural('inbox.subtitle.waiting', pede.length) : '',
    naoVistosAgora ? plural('inbox.subtitle.unread', naoVistosAgora) : '',
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <div className={`pagina caixa ${aberto ? 'com-previa' : ''}`}>
      <TeclasCaixa
        ordem={ordem}
        sel={sel}
        setSel={setSel}
        abre={abre}
        arquiva={(i) => !i.pendente && arquiva(i.chaves)}
      />
      <header className="pagina-topo">
        <div>
          <h1>{t('inbox.title')}</h1>
          <p className="discreto">{subtitulo || t('inbox.allCaughtUp')}</p>
        </div>
        {resto.length > 0 && (
          <Botao pequeno tipo="fantasma" icone="ok" onClick={() => arquiva(resto.flatMap((i) => i.chaves))}>
            {t('inbox.archiveRest')}
          </Botao>
        )}
      </header>
      <div className="filtros margem-baixo">
        {FILTROS_CAIXA.map(([k, rotuloFiltro, f]) => {
          const n = caixa.itens.filter(DA_CAIXA).filter(f).length
          return (
            <button
              key={k}
              type="button"
              className={`pilula ${filtro === k ? 'sel' : ''}`}
              aria-pressed={filtro === k}
              onClick={() => setFiltro(k)}
            >
              {t(rotuloFiltro)}
              {n > 0 && <span className="discreto"> {n}</span>}
            </button>
          )
        })}
      </div>
      {itens.length === 0 ? (
        <Vazio
          titulo={t('inbox.allCaughtUp')}
          texto={filtro === 'tudo' ? t('inbox.empty.all') : t('inbox.empty.filtered')}
          estado="parado"
        />
      ) : (
        <div className="caixa-corpo">
          <div className="caixa-colunas">
            {pede.length > 0 && (
              <section aria-label={t('inbox.filter.waiting')}>
                <p className="secao-titulo papel-texto-atencao">
                  {t('inbox.section.waiting', { n: pede.length })}
                </p>
                <ul className="caixa-lista">{pede.map(linha)}</ul>
              </section>
            )}
            {grupos.map(({ g, itens: doGrupo }) => {
              const n = doGrupo.filter((i) => i.em > vista).length
              return (
                <section key={g} aria-label={t(NOME_DO_GRUPO[g])}>
                  <p className="secao-titulo">
                    {t(NOME_DO_GRUPO[g]).toUpperCase()}
                    {n ? ` · ${n} ${plural('inbox.unread', n).toUpperCase()}` : ''}
                  </p>
                  <ul className="caixa-lista">{doGrupo.map(linha)}</ul>
                </section>
              )
            })}
          </div>
          {aberto && (
            <PreviaCaixa
              item={aberto}
              fecha={() => setSel(null)}
              abre={() => abre(aberto)}
              arquiva={() => {
                const i = ordem.indexOf(aberto)
                setSel(ordem[i + 1]?.chave ?? ordem[i - 1]?.chave ?? null)
                arquiva(aberto.chaves)
              }}
            />
          )}
        </div>
      )}
    </div>
  )
}
