import { agentColor } from '@broto/tokens'
import { type Agent, createCycle, type Department, modeName, modeOf } from '@broto/types'
import { type DragEvent, type ReactNode, useState } from 'react'
import { api } from '../../cliente/api'
import { go } from '../../cliente/route'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { changeInBatch, manage, type Node, tree } from '../../comum/team'
import { WithWho } from '../../comum/WithWho'
import { Broto } from '../../primitivas/Broto'
import { Segmented } from '../../primitivas/base'
import { Icon } from '../../primitivas/Icon'
import { Modal } from '../../primitivas/Modal'
import { noticesNotify, notifyError } from '../../primitivas/Notices'
import { AvatarPerson, ROLE_NAME } from '../../primitivas/People'
import { useSituacoes } from './Agentes'

type Arrasto = { tipo: 'agente' | 'setor'; id: string }
const TIPO = 'application/x-broto-equipe'

const pegaArrasto = (e: DragEvent): Arrasto | null => {
  try {
    return JSON.parse(e.dataTransfer.getData(TIPO)) as Arrasto
  } catch {
    return null
  }
}

function useAlvo(aceita: (a: Arrasto) => boolean, solta: (a: Arrasto) => void) {
  const [sobre, setSobre] = useState(false)
  return {
    sobre,
    props: {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes(TIPO)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setSobre(true)
      },
      onDragLeave: () => setSobre(false),
      onDrop: (e: DragEvent) => {
        setSobre(false)
        const a = pegaArrasto(e)
        if (!a || !aceita(a)) return
        e.preventDefault()
        e.stopPropagation()
        solta(a)
      },
    },
  }
}

export function Organograma() {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const [modo, setModo] = useState<'pessoa' | 'setor'>('setor')
  const [organiza, setOrganiza] = useState<Agent | null>(null)
  if (!painel) return null
  const principal = painel.agentes.find((a) => a.id === painel.workspace.ajustes.principalId)
  return (
    <div className="tm-rolagem">
      <section className="tm-coluna tm-org">
        <div className="tm-barra">
          <Segmented
            rotulo={t('team.org.modeLabel')}
            valor={modo}
            muda={setModo}
            opcoes={[
              { valor: 'pessoa', texto: t('team.org.byPerson') },
              { valor: 'setor', texto: t('team.org.byDepartment') },
            ]}
          />
          <span className="tm-folga" />
          <span
            className="tm-dica"
            title={modo === 'pessoa' ? t('team.org.tipPerson') : t('team.org.tipDepartment')}
          >
            {t('team.org.dragTip')}
          </span>
        </div>
        <div className="tm-org-raiz">
          <div className="tm-no">
            <span className="tm-logo">
              <Icon nome="broto" tamanho={16} />
            </span>
            <span className="tm-no-textos">
              <strong>{painel.workspace.nome}</strong>
              <small>{t('team.org.workspace')}</small>
            </span>
          </div>
          {principal && (
            <>
              <span className="tm-fio" />
              <button type="button" className="tm-no" onClick={() => setOrganiza(principal)}>
                <Broto
                  cor={principal.cor}
                  agenteId={principal.id}
                  expressao={principal.expressao}
                  estado={principal.estado}
                  tamanho={32}
                />
                <span>{t('team.org.withYou', { name: principal.nome })}</span>
              </button>
            </>
          )}
        </div>
        {modo === 'pessoa' ? <PorPessoa organiza={setOrganiza} /> : <PorSetor organiza={setOrganiza} />}
      </section>
      {organiza && (
        <Modal
          titulo={t('team.org.organize', { name: organiza.nome })}
          texto={organiza.funcao || undefined}
          fecha={() => setOrganiza(null)}
        >
          <WithWho agente={organiza} compacto />
        </Modal>
      )}
    </div>
  )
}

function PorPessoa({ organiza }: { organiza: (a: Agent) => void }) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  if (!painel) return null
  const doSetor = (a: Agent) => painel.setores.find((s) => s.id === a.setorId)
  const colunas = painel.membros
    .map((m) => ({
      membro: m,
      agentes: painel.agentes.filter(
        (a) => a.responsavelId === m.id || (!a.responsavelId && doSetor(a)?.responsavelId === m.id),
      ),
    }))
    .filter(
      (c) =>
        c.agentes.length ||
        c.membro.cargo === 'owner' ||
        painel.setores.some((s) => s.responsavelId === c.membro.id),
    )
  const semNinguem = painel.agentes.filter((a) => !a.responsavelId && !doSetor(a)?.responsavelId)
  return (
    <div className="org-colunas">
      {colunas.map(({ membro: m, agentes }) => (
        <ColunaPessoa
          key={m.id}
          id={m.id}
          titulo={m.id === eu ? t('team.org.youSuffix', { name: m.nome }) : m.nome}
          nome={m.nome}
          sub={ROLE_NAME[m.cargo]}
          marca={<AvatarPerson nome={m.nome} tamanho={26} voce={m.id === eu} />}
        >
          <Arvore agentes={agentes} organiza={organiza} />
        </ColunaPessoa>
      ))}
      {(semNinguem.length > 0 || painel.agentes.length === 0) && (
        <ColunaPessoa
          id={null}
          titulo={t('team.org.admins')}
          sub={t('team.org.adminsSub')}
          marca={
            <span className="org-icone">
              <Icon nome="escudo" tamanho={14} />
            </span>
          }
        >
          {semNinguem.length ? (
            <Arvore agentes={semNinguem} organiza={organiza} />
          ) : (
            <p className="discreto pequeno org-vazio">{t('team.org.nobody')}</p>
          )}
        </ColunaPessoa>
      )}
    </div>
  )
}

function ColunaPessoa({
  id,
  titulo,
  nome,
  sub,
  marca,
  children,
}: {
  id: string | null
  titulo: string
  nome?: string
  sub: string
  marca: ReactNode
  children: ReactNode
}) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const alvo = useAlvo(
    (a) => a.tipo === 'agente',
    (a) => {
      const ag = painel?.agentes.find((x) => x.id === a.id)
      if (!ag || !painel || ag.responsavelId === id) return
      if (!manage(painel, eu, ag))
        return noticesNotify(t('team.org.onlyOwner', { name: ag.nome }), { erro: true })
      changeInBatch([ag], { responsavelId: id }, (n) =>
        id ? t('team.org.nowLooksAfter', { who: nome ?? titulo, n }) : t('team.org.adminsNow', { n }),
      )
    },
  )
  return (
    <div className="org-coluna">
      <div className={`org-no org-pessoa ${alvo.sobre ? 'alvo-drop' : ''}`} {...alvo.props}>
        {marca}
        <span className="org-textos">
          <strong>{titulo}</strong>
          <span className="discreto pequeno">{sub}</span>
        </span>
      </div>
      <div className="org-galhos">{children}</div>
    </div>
  )
}

function Arvore({ agentes, organiza }: { agentes: Agent[]; organiza: (a: Agent) => void }) {
  const nos = tree(agentes)
  if (!nos.length) return null
  return (
    <ul className="org-arvore">
      {nos.map((n) => (
        <Galho key={n.agente.id} no={n} organiza={organiza} raiz />
      ))}
    </ul>
  )
}

function Galho({ no, organiza, raiz = false }: { no: Node; organiza: (a: Agent) => void; raiz?: boolean }) {
  return (
    <li>
      <CartaoAgente agente={no.agente} organiza={organiza} mostraChefe={raiz} />
      {no.filhos.length > 0 && (
        <ul className="org-arvore">
          {no.filhos.map((f) => (
            <Galho key={f.agente.id} no={f} organiza={organiza} />
          ))}
        </ul>
      )}
    </li>
  )
}

function CartaoAgente({
  agente: a,
  organiza,
  mostraChefe,
}: {
  agente: Agent
  organiza: (a: Agent) => void
  mostraChefe: boolean
}) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const situacoes = useSituacoes()
  const alvo = useAlvo(
    (x) => x.id !== a.id,
    (x) => {
      if (!painel) return
      if (x.tipo === 'setor') {
        const s = painel.setores.find((y) => y.id === x.id)
        if (s) supervisor(ws, s, a, t)
        return
      }
      const ag = painel.agentes.find((y) => y.id === x.id)
      if (!ag || ag.respondeA === a.id) return
      if (!manage(painel, eu, ag))
        return noticesNotify(t('team.org.onlyOwner', { name: ag.nome }), { erro: true })
      if (createCycle(ag.id, a.id, painel.agentes))
        return noticesNotify(t('team.org.cycle', { a: a.nome, b: ag.nome }), { erro: true })
      changeInBatch([ag], { respondeA: a.id }, (n) => t('team.org.answersNow', { n, name: a.nome }))
    },
  )
  if (!painel) return null
  const chefe = painel.agentes.find((x) => x.id === a.respondeA)
  const situacao = situacoes.de(a)
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: drag and drop; by keyboard, the Organize button does the same
    <div
      className={`org-no org-agente ${alvo.sobre ? 'alvo-drop' : ''} ${a.pausado ? 'pausado' : ''}`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(TIPO, JSON.stringify({ tipo: 'agent', id: a.id }))
        e.dataTransfer.effectAllowed = 'move'
      }}
      {...alvo.props}
    >
      <button type="button" className="org-agente-abre" onClick={() => go(`/w/${ws}/a/${a.id}`)}>
        <Broto
          cor={a.cor}
          agenteId={a.id}
          expressao={a.expressao}
          estado={a.pausado ? 'sleeping' : a.estado}
          tamanho={28}
        />
        <span className="org-textos">
          <strong>{a.nome}</strong>
          <span>
            {a.funcao || t('team.common.defaultRole')}
            {a.estado === 'sleeping' || a.pausado
              ? `, ${t(a.pausado ? 'team.status.paused' : 'team.status.sleeping').toLowerCase()}`
              : ''}
          </span>
          {chefe && mostraChefe && (
            <span className="org-responde">{t('team.org.answersTo', { name: chefe.nome })}</span>
          )}
        </span>
      </button>
      {situacao.tom !== 'quieto' && (
        <span
          role="img"
          aria-label={t(situacao.chave, { title: situacao.titulo ?? '' })}
          className={`tm-ponto ${situacao.tom}`}
        />
      )}
      <button
        type="button"
        className="botao-icone org-organiza"
        aria-label={t('team.org.handleLabel', { name: a.nome })}
        data-dica={t('team.org.handleTip')}
        onClick={() => organiza(a)}
      >
        <Icon nome="alca" tamanho={14} />
      </button>
    </div>
  )
}

async function supervisor(ws: string, s: Department, a: Agent, t: ReturnType<typeof useT>['t']) {
  const antes = s.supervisorId
  try {
    await api.mudaSetor(ws, s.id, { supervisorId: a.id })
    noticesNotify(t('team.org.supervised', { department: s.nome, name: a.nome }), {
      desfazer: () => api.mudaSetor(ws, s.id, { supervisorId: antes }).then(() => {}),
    })
  } catch (e) {
    notifyError(e)
  }
}

function PorSetor({ organiza }: { organiza: (a: Agent) => void }) {
  const painel = useEstado((e) => e.painel)
  if (!painel) return null
  const sem = painel.agentes.filter((a) => !painel.setores.some((s) => s.id === a.setorId))
  return (
    <div className="org-colunas">
      {painel.setores.map((s) => (
        <ColunaSetor
          key={s.id}
          setor={s}
          agentes={painel.agentes.filter((a) => a.setorId === s.id)}
          organiza={organiza}
        />
      ))}
      <ColunaSetor setor={null} agentes={sem} organiza={organiza} />
    </div>
  )
}

function ColunaSetor({
  setor: s,
  agentes,
  organiza,
}: {
  setor: Department | null
  agentes: Agent[]
  organiza: (a: Agent) => void
}) {
  const { t, plural } = useT()
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const alvo = useAlvo(
    (a) => a.tipo === 'agente',
    (a) => {
      const ag = painel?.agentes.find((x) => x.id === a.id)
      if (!ag || !painel || ag.setorId === (s?.id ?? null)) return
      if (!manage(painel, eu, ag))
        return noticesNotify(t('team.org.onlyOwnerDepartment', { name: ag.nome }), { erro: true })
      changeInBatch([ag], { setorId: s?.id ?? null }, (n) =>
        s ? t('team.org.wentTo', { n, department: s.nome }) : t('team.org.noDepartment', { n }),
      )
    },
  )
  if (!painel) return null
  const nome = (id: string | null) => painel.membros.find((m) => m.id === id)?.nome
  const resp = [nome(s?.responsavelId ?? null), nome(s?.substitutoId ?? null)].filter(Boolean)
  const sup = painel.agentes.find((a) => a.id === s?.supervisorId)
  const modo = s ? modeOf(s.autonomia) : null
  const linha = [
    resp.length
      ? t('team.org.ownerLine', { name: resp.join(', ') })
      : s
        ? t('team.org.noOwner').replace(' · ', '')
        : '',
    sup ? t('team.org.supervisor', { name: sup.nome }) : '',
    modo ? t('team.org.autonomyLine', { mode: modeName(modo).toLowerCase() }) : '',
  ].filter(Boolean)
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: drag and drop; by keyboard, the Sectors page does the same
    <div
      className={`org-coluna org-setor ${alvo.sobre ? 'alvo-drop' : ''}`}
      draggable={!!s}
      onDragStart={(e) => {
        if (!s || e.target !== e.currentTarget) return
        e.dataTransfer.setData(TIPO, JSON.stringify({ tipo: 'setor', id: s.id }))
      }}
      {...alvo.props}
    >
      <div className="org-setor-topo">
        <span className="org-setor-nome">
          <i
            style={s ? ({ background: agentColor[s.cor as keyof typeof agentColor] } as never) : undefined}
          />
          <strong>{s?.nome ?? t('team.org.noDepartmentName')}</strong>
          <small>{plural('team.count.agents', agentes.length)}</small>
        </span>
        <small>{s ? linha.join(' · ') : t('team.org.dragToDepartment')}</small>
      </div>
      <div className="org-galhos">
        {agentes.length ? (
          <Arvore agentes={agentes} organiza={organiza} />
        ) : (
          <p className="org-vazio">{s ? t('team.org.dragHere') : t('team.org.allHaveDepartment')}</p>
        )}
      </div>
    </div>
  )
}
