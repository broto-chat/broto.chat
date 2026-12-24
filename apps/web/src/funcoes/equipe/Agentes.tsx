import type { Agent } from '@broto/types'
import { useState } from 'react'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { MODELOS } from '../../comum/modelosDeAgente'
import { pedidosPorAgente } from '../../comum/pedidos'
import { situacaoDoAgente } from '../../comum/situacaoDoAgente'
import { estaTrabalhando, nomePessoa } from '../../comum/time'
import { Broto } from '../../primitivas/Broto'
import { Icone } from '../../primitivas/Icone'
import { Menu } from '../../primitivas/Menu'
import { Galeria } from './Galeria'
import { type Agrupa, Lista } from './Lista'

export type VistaAgentes = 'galeria' | 'lista'
type Filtro = 'todos' | 'trabalhando' | 'esperando'

export function useSituacoes() {
  const painel = useEstado((e) => e.painel)
  const caixa = useEstado((e) => e.caixa)
  const execucoes = useEstado((e) => e.execucoes)
  const pedidos = pedidosPorAgente(caixa?.itens, painel?.aprovacoes ?? [])
  const espera = (a: Agent) => {
    const p = pedidos.get(a.id)
    return !a.pausado && !!p && p !== 'falha'
  }
  return {
    pedidos,
    espera,
    de: (a: Agent) =>
      situacaoDoAgente(
        a,
        pedidos.get(a.id),
        Object.values(execucoes).find((e) => e.agenteId === a.id && e.estado === 'running')?.titulo,
      ),
    peso: (a: Agent) =>
      espera(a)
        ? 0
        : estaTrabalhando(a)
          ? 1
          : pedidos.get(a.id) === 'falha' || a.estado === 'failed'
            ? 2
            : a.pausado || a.estado === 'sleeping'
              ? 4
              : 3,
  }
}

export function Agentes({
  vista,
  muda,
  novoAgente,
  podeCriar,
}: {
  vista: VistaAgentes
  muda: (v: VistaAgentes) => void
  novoAgente: () => void
  podeCriar: boolean
}) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const situacoes = useSituacoes()
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [busca, setBusca] = useState('')
  const [meus, setMeus] = useState(false)
  const [semDono, setSemDono] = useState(false)
  const [agrupa, setAgrupa] = useState<Agrupa>('setor')
  if (!painel) return null
  if (painel.agentes.length === 0) return <SemAgentes novoAgente={novoAgente} podeCriar={podeCriar} />

  const termo = busca.trim().toLowerCase()
  const testes: Record<Filtro, (a: Agent) => boolean> = {
    todos: () => true,
    trabalhando: estaTrabalhando,
    esperando: situacoes.espera,
  }
  const agentes = painel.agentes
    .filter(testes[filtro])
    .filter((a) => !meus || a.responsavelId === eu)
    .filter((a) => !semDono || !a.responsavelId)
    .filter(
      (a) =>
        !termo ||
        a.nome.toLowerCase().includes(termo) ||
        a.funcao.toLowerCase().includes(termo) ||
        (nomePessoa(painel, a.responsavelId) ?? '').toLowerCase().includes(termo),
    )
  const marcado = (sim: boolean) => (sim ? 'feito' : 'x')

  const barra = (
    <div className="tm-barra">
      <fieldset className="tm-seg" aria-label={t('team.filter.label')}>
        {(['todos', 'trabalhando', 'esperando'] as const).map((f) => {
          const n = painel.agentes.filter(testes[f]).length
          const rotulo = {
            todos: t('team.filter.all'),
            trabalhando: t('team.filter.working'),
            esperando: t('team.filter.waiting'),
          }[f]
          return (
            <button key={f} type="button" aria-pressed={filtro === f} onClick={() => setFiltro(f)}>
              {rotulo}
              <span className={f === 'esperando' && n > 0 && vista === 'lista' ? 'tm-pede' : ''}>{n}</span>
            </button>
          )
        })}
      </fieldset>
      <fieldset className="tm-seg" aria-label={t('team.view.label')}>
        {(['galeria', 'lista'] as const).map((v) => (
          <button key={v} type="button" aria-pressed={vista === v} onClick={() => muda(v)}>
            {v === 'galeria' ? t('team.view.gallery') : t('team.view.list')}
          </button>
        ))}
      </fieldset>
      <span className="tm-folga" />
      {vista === 'lista' && (
        <Menu
          rotulo={t('team.table.options')}
          icone="filtro"
          className="tm-filtrar"
          itens={[
            { rotulo: t('team.list.pill.mine'), icone: marcado(meus), faz: () => setMeus((v) => !v) },
            {
              rotulo: t('team.list.withAdmins'),
              icone: marcado(semDono),
              faz: () => setSemDono((v) => !v),
            },
            {
              rotulo: t('team.list.groupDepartment'),
              icone: marcado(agrupa === 'setor'),
              separa: true,
              faz: () => setAgrupa('setor'),
            },
            {
              rotulo: t('team.list.groupOwner'),
              icone: marcado(agrupa === 'responsavel'),
              faz: () => setAgrupa('responsavel'),
            },
            {
              rotulo: t('team.list.groupNone'),
              icone: marcado(agrupa === 'nada'),
              faz: () => setAgrupa('nada'),
            },
          ]}
        />
      )}
      <label className="tm-busca">
        <Icone nome="busca" tamanho={15} />
        <input
          type="search"
          placeholder={t('team.list.search')}
          aria-label={t('team.list.searchLabel')}
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      </label>
    </div>
  )

  if (vista === 'lista')
    return (
      <>
        {barra}
        <Lista agentes={agentes} agrupa={agentes.length ? agrupa : 'nada'} />
      </>
    )
  return (
    <div className="tm-rolagem">
      <div className="tm-coluna">
        {barra}
        <Galeria agentes={agentes} novoAgente={podeCriar ? novoAgente : null} />
      </div>
    </div>
  )
}

function SemAgentes({ novoAgente, podeCriar }: { novoAgente: () => void; podeCriar: boolean }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  return (
    <div className="tm-vazio">
      <div className="tm-vazio-conteudo">
        <Broto cor="ouro" tamanho={150} seguir interativo />
        <h2>{t('team.empty.title')}</h2>
        <p>{t('team.empty.text')}</p>
        {podeCriar && (
          <>
            <button type="button" className="tm-btn claro grande" onClick={novoAgente}>
              {t('team.empty.create')}
            </button>
            <span className="tm-vazio-ou">{t('team.empty.ready')}</span>
            <div className="tm-fichas">
              {MODELOS.filter((m) => m.id !== 'zero').map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="tm-ficha"
                  onClick={() => vai(`/w/${ws}/novo/${m.id}`)}
                >
                  <Broto cor={m.cor} tamanho={28} />
                  {m.funcao ? t(m.funcao) : ''}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
