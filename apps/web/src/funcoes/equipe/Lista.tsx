import { type Agent, PROVIDERS } from '@broto/types'
import { type ReactNode, useState } from 'react'
import { api, type MapaEquipe } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { nomeDoModelo } from '../../comum/Modelo'
import { conversaCom, gerencio, mudaEmLote } from '../../comum/time'
import { useCarrega } from '../../ganchos/carga'
import { Broto } from '../../primitivas/Broto'
import { CartaoComPonteiro } from '../../primitivas/CartaoComPonteiro'
import { AvatarPessoa, MarcaSetor } from '../../primitivas/Gente'
import { Icone } from '../../primitivas/Icone'
import { type ItemMenu, Menu } from '../../primitivas/Menu'
import { useSituacoes } from './Agentes'
import { NovoSetor } from './ListaPessoas'

export type Agrupa = 'setor' | 'responsavel' | 'nada'

const LIMITE = 7

interface Grupo {
  chave: string
  titulo: string
  marca?: ReactNode
  agentes: Agent[]
}

export function useCanaisDosAgentes() {
  const ws = useEstado((e) => e.ws) as string
  const [mapa, setMapa] = useState<MapaEquipe | null>(null)
  useCarrega(
    () =>
      api
        .mapa(ws)
        .then(setMapa)
        .catch(() => {}),
    [ws],
    { aviso: (a) => a.tipo === 'conversa' },
  )
  return mapa
}

export function Lista({ agentes, agrupa }: { agentes: Agent[]; agrupa: Agrupa }) {
  const { t, plural } = useT()
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const situacoes = useSituacoes()
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [ordem, setOrdem] = useState<'nome' | 'agora'>('agora')
  const [fechados, setFechados] = useState<Set<string>>(new Set())
  const [inteiros, setInteiros] = useState<Set<string>>(new Set())
  if (!painel) return null

  const alternaEm = (set: typeof setSel) => (id: string) =>
    set((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const lista = [...agentes].sort(
    (a, b) => (ordem === 'agora' ? situacoes.peso(a) - situacoes.peso(b) : 0) || a.nome.localeCompare(b.nome),
  )
  const precisam = lista.filter(situacoes.espera)
  const resto = lista.filter((a) => !situacoes.espera(a))
  const grupos: Grupo[] =
    agrupa === 'setor'
      ? [
          ...painel.setores.map((s) => ({
            chave: s.id,
            titulo: s.nome,
            marca: <MarcaSetor setor={s} />,
            agentes: resto.filter((a) => a.setorId === s.id),
          })),
          {
            chave: 'sem',
            titulo: t('team.list.noDepartment'),
            agentes: resto.filter((a) => !painel.setores.some((s) => s.id === a.setorId)),
          },
        ]
      : agrupa === 'responsavel'
        ? [
            ...painel.membros.map((m) => ({
              chave: m.id,
              titulo: m.id === eu ? t('team.org.youSuffix', { name: m.nome }) : m.nome,
              marca: <AvatarPessoa nome={m.nome} tamanho={16} />,
              agentes: resto.filter((a) => a.responsavelId === m.id),
            })),
            {
              chave: 'sem',
              titulo: t('team.list.withAdmins'),
              agentes: resto.filter((a) => !a.responsavelId),
            },
          ]
        : [{ chave: 'todos', titulo: t('team.list.agents'), agentes: resto }]
  const visiveis = grupos.filter((g) => g.agentes.length > 0)
  const escolhidos = painel.agentes.filter((a) => sel.has(a.id))

  const resumo = (g: Grupo) => {
    const tons = g.agentes.map((a) => situacoes.de(a))
    const conta = (chave: string) => tons.filter((s) => s.chave === chave).length
    const trabalhando = tons.filter((s) => s.tom === 'ao-vivo').length
    const falhou = tons.filter((s) => s.tom === 'erro').length
    const dormindo = conta('team.status.sleeping')
    const partes = [
      trabalhando ? plural('team.table.working', trabalhando) : '',
      falhou ? plural('team.table.failed', falhou) : '',
      dormindo ? plural('team.table.sleeping', dormindo) : '',
    ].filter(Boolean)
    return partes.length ? partes.join(' · ') : t('team.table.allAvailable')
  }

  const linhas = (g: Agent[]) =>
    g.map((a) => (
      <Linha
        key={a.id}
        agente={a}
        marcado={sel.has(a.id)}
        escolhendo={sel.size > 0}
        alterna={() => alternaEm(setSel)(a.id)}
      />
    ))

  return (
    <div className="tm-tabela-rolagem">
      {agentes.length === 0 && <p className="tm-nada">{t('team.list.emptyFiltered')}</p>}
      {precisam.length > 0 && (
        <section className="tm-grupo" aria-label={t('team.table.needsYou')}>
          <button
            type="button"
            className="tm-grupo-topo"
            aria-expanded={!fechados.has('precisa')}
            onClick={() => alternaEm(setFechados)('precisa')}
          >
            <Icone nome={fechados.has('precisa') ? 'direita' : 'baixo'} tamanho={13} />
            <i className="tm-ponto atencao" />
            <strong>{t('team.table.needsYou')}</strong>
            <span>{precisam.length}</span>
          </button>
          {!fechados.has('precisa') && linhas(precisam)}
        </section>
      )}
      {visiveis.map((g, i) => {
        const fechado = fechados.has(g.chave)
        const corta = !inteiros.has(g.chave) && g.agentes.length > LIMITE + 1
        return (
          <section key={g.chave} className="tm-grupo" aria-label={g.titulo}>
            <button
              type="button"
              className="tm-grupo-topo"
              aria-expanded={!fechado}
              onClick={() => alternaEm(setFechados)(g.chave)}
            >
              <Icone nome={fechado ? 'direita' : 'baixo'} tamanho={13} />
              {g.marca}
              <strong>{g.titulo}</strong>
              <span>{g.agentes.length}</span>
              <em>{resumo(g)}</em>
            </button>
            {!fechado && i === 0 && (
              <div className="tm-linha tm-cabeca">
                <button type="button" aria-pressed={ordem === 'nome'} onClick={() => setOrdem('nome')}>
                  {t('team.list.col.agent')}
                </button>
                <span>{t('team.list.col.role')}</span>
                <button type="button" aria-pressed={ordem === 'agora'} onClick={() => setOrdem('agora')}>
                  {t('team.table.now')}
                </button>
                <span>{t('team.table.owner')}</span>
                <span>{t('team.table.model')}</span>
              </div>
            )}
            {!fechado && linhas(corta ? g.agentes.slice(0, LIMITE) : g.agentes)}
            {!fechado && corta && (
              <button
                type="button"
                className="tm-mais-linhas"
                onClick={() => alternaEm(setInteiros)(g.chave)}
              >
                {plural('team.table.more', g.agentes.length - LIMITE, { name: g.titulo })}
              </button>
            )}
          </section>
        )
      })}
      {escolhidos.length > 0 && <BarraLote agentes={escolhidos} limpa={() => setSel(new Set())} />}
    </div>
  )
}

function Linha({
  agente: a,
  marcado,
  escolhendo,
  alterna,
}: {
  agente: Agent
  marcado: boolean
  escolhendo: boolean
  alterna: () => void
}) {
  const { t, plural } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const situacoes = useSituacoes()
  if (!painel) return null
  const resp = painel.membros.find((m) => m.id === a.responsavelId)
  const posso = gerencio(painel, eu, a)
  const s = situacoes.de(a)
  const acoes: ItemMenu[] = [
    { rotulo: t('team.list.action.chat'), icone: 'conversa', faz: () => conversaCom(a) },
    { rotulo: t('team.list.action.profile'), icone: 'usuario', faz: () => vai(`/w/${ws}/a/${a.id}`) },
    {
      rotulo: a.pausado ? t('team.list.action.resume') : t('team.list.action.pause'),
      icone: a.pausado ? 'play' : 'pausa',
      desativado: !posso,
      faz: () =>
        mudaEmLote([a], { pausado: !a.pausado }, (names) =>
          plural(a.pausado ? 'team.list.batch.resumed' : 'team.list.batch.paused', 1, { names }),
        ),
    },
    {
      rotulo: marcado ? t('team.list.action.unselect') : t('team.list.action.select'),
      icone: 'feito',
      separa: true,
      faz: alterna,
    },
  ]
  return (
    <CartaoComPonteiro
      agente={a}
      rapido={false}
      className={`te-linha tm-linha ${marcado ? 'marcada' : ''} ${escolhendo ? 'escolhendo' : ''}`}
    >
      <span className="tm-quem">
        <span className="tm-avatar">
          <Broto
            cor={a.cor}
            agenteId={a.id}
            estado={a.pausado ? 'sleeping' : a.estado}
            expressao={a.expressao}
            tamanho={20}
          />
          <input
            type="checkbox"
            className="caixinha"
            checked={marcado}
            onChange={alterna}
            aria-label={t('team.list.selectOne', { name: a.nome })}
          />
        </span>
        <button type="button" className="tm-abre" onClick={() => vai(`/w/${ws}/a/${a.id}`)}>
          {a.nome}
          {painel.workspace.ajustes.principalId === a.id && (
            <>
              {' '}
              <small>{t('team.gallery.main')}</small>
            </>
          )}
        </button>
      </span>
      <span className="tm-corta tm-funcao">{a.funcao}</span>
      <span className={`tm-agora ${s.tom}`}>
        <i />
        <span className="tm-corta">{t(s.chave, { title: s.titulo ?? '' })}</span>
      </span>
      <span className="tm-resp">
        {resp ? <AvatarPessoa nome={resp.nome} tamanho={18} /> : null}
        <span className="tm-corta">
          {resp ? (resp.id === eu ? t('team.map.you') : resp.nome) : t('team.org.admins')}
        </span>
      </span>
      <span className="tm-modelo">
        <span className="tm-corta">{nomeDoModelo(a.provedor, a.modelo)}</span>
        <Menu itens={acoes} rotulo={t('team.list.options', { name: a.nome })} />
      </span>
    </CartaoComPonteiro>
  )
}

function BarraLote({ agentes, limpa }: { agentes: Agent[]; limpa: () => void }) {
  const { t, plural } = useT()
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [novoSetor, setNovoSetor] = useState(false)
  if (!painel) return null
  const n = agentes.length
  const todosPausados = agentes.every((a) => a.pausado)
  const setores: ItemMenu[] = [
    ...painel.setores.map((s): ItemMenu => ({
      rotulo: s.nome,
      icone: 'pilha',
      faz: () =>
        mudaEmLote(agentes, { setorId: s.id }, (names) =>
          plural('team.list.batch.movedDepartment', n, { names, department: s.nome }),
        ),
    })),
    {
      rotulo: t('team.list.noDepartment'),
      icone: 'x',
      separa: painel.setores.length > 0,
      faz: () =>
        mudaEmLote(agentes, { setorId: null }, (names) =>
          plural('team.list.batch.noDepartment', n, { names }),
        ),
    },
    ...(painel.permissoes.includes('equipe.organizar')
      ? [
          {
            rotulo: t('team.list.batch.newDepartment'),
            icone: 'mais' as const,
            faz: () => setNovoSetor(true),
          },
        ]
      : []),
  ]
  const pessoas: ItemMenu[] = [
    ...painel.membros.map((m): ItemMenu => ({
      rotulo: m.id === eu ? t('team.org.youSuffix', { name: m.nome }) : m.nome,
      icone: 'usuario',
      faz: () =>
        mudaEmLote(agentes, { responsavelId: m.id }, (x) =>
          t('team.org.nowLooksAfter', { who: m.id === eu ? t('team.map.you') : m.nome, n: x }),
        ),
    })),
    {
      rotulo: t('team.list.batch.administrators'),
      icone: 'escudo',
      separa: true,
      faz: () => mudaEmLote(agentes, { responsavelId: null }, (x) => t('team.org.adminsNow', { n: x })),
    },
  ]
  const cerebros: ItemMenu[] = PROVIDERS.filter((p) => p.id !== 'demo').flatMap((p) =>
    p.modelos.map((m): ItemMenu => ({
      rotulo: `${nomeDoModelo(p.id, m)} · ${p.nome}`,
      icone: p.local ? 'computador' : 'ia',
      faz: () =>
        mudaEmLote(agentes, { provedor: p.id, modelo: m }, (names) =>
          plural('team.list.batch.thinks', n, { names, model: nomeDoModelo(p.id, m) }),
        ),
    })),
  )
  return (
    <div className="barra-lote" role="toolbar" aria-label={t('team.list.batch.toolbar')}>
      <strong>{plural('team.count.agents', n)}</strong>
      <Menu
        rotulo={t('team.list.batch.changeAi')}
        itens={cerebros}
        gatilho={
          <>
            <Icone nome="ia" tamanho={14} /> {t('team.list.batch.changeAi')}
          </>
        }
      />
      <Menu
        rotulo={t('team.list.batch.changeDepartment')}
        itens={setores}
        gatilho={
          <>
            <Icone nome="pilha" tamanho={14} /> {t('team.list.batch.changeDepartment')}
          </>
        }
      />
      <Menu
        rotulo={t('team.list.batch.changeOwner')}
        itens={pessoas}
        gatilho={
          <>
            <Icone nome="usuario" tamanho={14} /> {t('team.list.batch.changeOwner')}
          </>
        }
      />
      <button
        type="button"
        className="botao botao-fantasma botao-p"
        onClick={() =>
          mudaEmLote(agentes, { pausado: !todosPausados }, (names) =>
            plural(todosPausados ? 'team.list.batch.resumed' : 'team.list.batch.paused', n, { names }),
          )
        }
      >
        <Icone nome={todosPausados ? 'play' : 'pausa'} tamanho={14} />{' '}
        {todosPausados ? t('team.list.action.resume') : t('team.list.action.pause')}
      </button>
      <button type="button" className="botao botao-fantasma botao-p" onClick={limpa}>
        <Icone nome="x" tamanho={14} /> {t('team.list.batch.clear')}
      </button>
      {novoSetor && <NovoSetor agentes={agentes} fecha={() => setNovoSetor(false)} />}
    </div>
  )
}
