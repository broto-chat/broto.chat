import { type Conversation as Conv, effectiveAccess, type Participant, type Run } from '@broto/types'
import { type ReactNode, useState } from 'react'
import { api, type RoutineDetail } from '../../client/api'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { modelName } from '../../common/Model'
import { agentMachine } from '../../common/machines'
import { RunDetail } from '../../common/RunDetail'
import { useFetched } from '../../hooks/fetched'
import { useAfter } from '../../hooks/teamPackage'
import { Broto, react } from '../../primitives/Broto'
import { INFO_STATE, initial, when } from '../../primitives/base'
import { CardWithPointer } from '../../primitives/CardWithPointer'
import { Icon } from '../../primitives/Icon'
import { ROLE_NAME } from '../../primitives/People'
import { AgentComputer, ScreenThumbnail } from './AgentComputer'
import { ChannelPermissions, permissionSummary } from './ChannelPermissions'
import { ComputerTab as Computador } from './ComputerTab'
import { SidePanel } from './SidePanel'

type Sub = 'raiz' | 'computador'

const DETAILS_BUTTON = '.conversa-topo-detalhes[aria-pressed]'

function Line({
  icon,
  label,
  value,
  onClick,
}: {
  icon: string
  label: string
  value: ReactNode
  onClick: () => void
}) {
  return (
    <button type="button" className="painel-linha" onClick={onClick}>
      <Icon name={icon} size={16} />
      <span className="linha-rotulo">{label}</span>
      <span className="espaco" />
      <span className="linha-valor">{value}</span>
      <Icon name="direita" size={14} />
    </button>
  )
}

function PanelTop({ title, onClose, onBack }: { title: string; onClose: () => void; onBack?: () => void }) {
  const { t } = useT()
  return (
    <header className="painel-topo">
      {onBack && (
        <button
          type="button"
          className="conversa-topo-botao"
          aria-label={t('chat.panel.back')}
          onClick={onBack}
        >
          <Icon name="esquerda" size={16} />
        </button>
      )}
      <h2 className="painel-titulo" tabIndex={-1}>
        {title}
      </h2>
      <button
        type="button"
        className="conversa-topo-botao"
        aria-label={t('chat.panel.close')}
        onClick={onClose}
      >
        <Icon name="x" size={16} />
      </button>
    </header>
  )
}

export function AgentPanel({
  agentId,
  onClose,
  onScreen = false,
  entra,
}: {
  agentId: string
  onClose: () => void
  onScreen?: boolean
  entra: boolean
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const agent = panel?.agentes.find((a) => a.id === agentId)
  const [sub, setSub] = useState<Sub>('raiz')
  useAfter(() => react(agentId, 'varre-sala', { prioridade: 'ocioso' }), 600, [agentId])
  const [detail, setDetail] = useState<string | null>(null)

  const profileData = useFetched(() => api.agente(ws, agentId), [ws, agentId], {
    aviso: (a) =>
      (a.tipo === 'rotina' && a.rotina.agenteId === agentId) ||
      (a.tipo === 'execucao' && a.execucao.agenteId === agentId && a.execucao.estado === 'ready'),
  })
  const memoryList = useFetched(() => api.memorias(ws, agentId), [ws, agentId], {
    aviso: (a) => a.tipo === 'memoria' && a.memoria.agenteId === agentId,
  })
  const routines = profileData.data?.rotinas
  const recent = profileData.data?.execucoes.slice(0, 5) ?? []
  const memories = memoryList.data?.filter((m) => m.estado === 'active').length
  const pending = (failed: boolean) => (failed ? t('ui.states.failedTitle') : '…')

  if (!agent || !panel) return null
  const profile = (tab = '') => go(`/w/${ws}/a/${agent.id}${tab ? `/${tab}` : ''}`)
  const released = panel.grupos.filter(
    (g) => effectiveAccess(agent, g.id, panel.workspace.ajustes.principalId) !== 'none',
  ).length
  const machine = panel.maquinas.find((m) => m.id === agentMachine(agent, panel.workspace))

  return (
    <SidePanel
      label={agent.nome}
      onClose={onClose}
      enter={entra}
      focus=".painel-titulo"
      back={DETAILS_BUTTON}
    >
      {(close) => (
        <>
          <PanelTop
            title={sub === 'raiz' ? t('chat.header.details') : t('chat.panel.computer')}
            onClose={close}
            {...(sub !== 'raiz' ? { onBack: () => setSub('raiz') } : {})}
          />

          <div className={`painel-rolagem ${sub !== 'raiz' ? 'painel-sub' : ''}`}>
            {sub === 'raiz' && (
              <>
                <CardWithPointer agent={agent} className="painel-quem">
                  <Broto
                    color={agent.cor}
                    state={agent.estado}
                    expression={agent.expressao}
                    agentId={agent.id}
                    size={64}
                    follow
                    interactive
                  />
                  <span className="painel-quem-textos">
                    <strong>{agent.nome}</strong>
                    <span>{agent.funcao || t('chat.panel.agent')}</span>
                  </span>
                  <button
                    type="button"
                    className="conversa-topo-botao"
                    aria-label={t('chat.panel.edit')}
                    title={t('chat.panel.edit')}
                    onClick={() => profile('appearance')}
                  >
                    <Icon name="lapis" size={16} />
                  </button>
                </CardWithPointer>
                {agent.instrucoes && <p className="painel-sobre">{agent.instrucoes}</p>}
                {agent.atividade && agent.estado !== 'idle' && (
                  <p className="painel-atividade">{agent.atividade}</p>
                )}

                <ScreenThumbnail agent={agent} onOpen={() => setSub('computador')} />

                {detail && <RunDetail id={detail} onClose={() => setDetail(null)} />}
                {recent.length > 0 && (
                  <section className="painel-secao">
                    <header>
                      <h3>{t('chat.panel.recentWork')}</h3>
                      <button type="button" className="link-botao" onClick={() => profile()}>
                        {t('chat.panel.seeAll')}
                      </button>
                    </header>
                    <ul className="painel-recentes">
                      {recent.slice(0, 3).map((e) => (
                        <li key={e.id}>
                          <button
                            type="button"
                            className="painel-recente"
                            title={t('chat.panel.recentWhy')}
                            onClick={() => setDetail(e.id)}
                          >
                            {e.estado !== 'ready' && (
                              <Icon
                                name={e.estado === 'failed' ? 'failed' : 'relogio'}
                                size={15}
                                className={`papel-texto-${e.estado === 'failed' ? 'erro' : e.estado === 'waiting' ? 'atencao' : 'neutro'}`}
                              />
                            )}
                            <span className="painel-recente-titulo">{e.titulo}</span>
                            <span className="painel-recente-quando">{when(e.atualizadoEm)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                <section className="painel-secao">
                  <header>
                    <h3>{t('chat.panel.howWorks', { nome: agent.nome })}</h3>
                  </header>
                  <div className="painel-grupo">
                    <Line
                      icon="chip"
                      label={t('chat.panel.brain')}
                      value={modelName(agent.provedor, agent.modelo)}
                      onClick={() => profile('brain')}
                    />
                    <Line
                      icon="escudo"
                      label={t('chat.panel.access')}
                      value={t('chat.panel.accessValue', { n: released, total: panel.grupos.length })}
                      onClick={() => profile('access')}
                    />
                    <Line
                      icon="computador"
                      label={t('chat.panel.computer')}
                      value={machine ? machine.nome : t('chat.panel.folderOnly')}
                      onClick={() => profile('computer')}
                    />
                    <Line
                      icon="memoria"
                      label={t('chat.panel.memory')}
                      value={
                        memories === undefined
                          ? pending(memoryList.failed)
                          : memories || t('chat.panel.memoryEmpty')
                      }
                      onClick={() => profile('memory')}
                    />
                    <Line
                      icon="relogio"
                      label={t('chat.panel.routines')}
                      value={
                        routines
                          ? routines.length || t('chat.panel.routinesNone')
                          : pending(profileData.failed)
                      }
                      onClick={() => profile('routines')}
                    />
                  </div>
                </section>
                <button
                  type="button"
                  className="botao botao-secundario painel-perfil"
                  onClick={() => profile()}
                >
                  {t('chat.panel.openProfile')}
                </button>
              </>
            )}
            {sub === 'computador' && (
              <>
                <AgentComputer agent={agent} />
                <p className="painel-grupo-titulo">{t('chat.panel.files')}</p>
                <Computador agent={agent} />
              </>
            )}
          </div>
        </>
      )}
    </SidePanel>
  )
}

export function ChannelPanel({
  conversation,
  participants,
  entra,
  onClose,
}: {
  conversation: Conv
  participants: Participant[]
  entra: boolean
  onClose: () => void
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const [add, setAdd] = useState(false)
  const [take, setTake] = useState<string | null>(null)
  const [permissions, setPermissions] = useState(false)
  if (!panel) return null
  const agents = participants
    .filter((p) => p.tipo === 'agent')
    .map((p) => panel.agentes.find((a) => a.id === p.id))
    .filter((a) => a !== undefined)
  const people = participants
    .filter((p) => p.tipo === 'person')
    .map((p) => panel.membros.find((m) => m.id === p.id))
    .filter((m) => m !== undefined)
  const outside = panel.agentes.filter((a) => !agents.some((x) => x.id === a.id))
  return (
    <SidePanel
      label={t('chat.panel.channelDetails')}
      onClose={onClose}
      enter={entra}
      focus=".painel-titulo"
      back={DETAILS_BUTTON}
    >
      {(close) => (
        <>
          <PanelTop title={t('chat.header.details')} onClose={close} />
          <div className="painel-rolagem">
            <div className="painel-identidade">
              <span className="canal-icone enorme">
                <Icon name="hash" size={30} />
              </span>
              <h2 className="painel-nome">#{conversation.nome}</h2>
              <p className="discreto centro">{conversation.descricao || t('chat.panel.noDescription')}</p>
            </div>
            <p className="painel-grupo-titulo">{t('chat.panel.agents', { n: agents.length })}</p>
            <div className="painel-grupo">
              {agents.map((a) => (
                <div key={a.id} className="painel-linha">
                  <Broto color={a.cor} agentId={a.id} state={a.estado} expression={a.expressao} size={30} />
                  <span className="linha-rotulo">{a.nome}</span>
                  <span className={`linha-valor papel-texto-${INFO_STATE[a.estado].papel}`}>
                    {INFO_STATE[a.estado].texto}
                  </span>
                  <button
                    type="button"
                    className={`botao-icone so-no-hover ${take === a.id ? 'perigo visivel' : ''}`}
                    aria-label={
                      take === a.id
                        ? t('chat.panel.removeConfirmLabel', { nome: a.nome })
                        : t('chat.panel.removeLabel', { nome: a.nome })
                    }
                    title={take === a.id ? t('chat.panel.removeConfirmTitle') : t('chat.panel.removeTitle')}
                    onClick={() => {
                      if (take !== a.id) {
                        setTake(a.id)
                        setTimeout(() => setTake((x) => (x === a.id ? null : x)), 3000)
                        return
                      }
                      api.participante(ws, conversation.id, { tipo: 'agent', id: a.id, remover: true })
                    }}
                  >
                    <Icon name="x" size={14} />
                  </button>
                </div>
              ))}
              {add ? (
                outside.length ? (
                  outside.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className="painel-linha"
                      onClick={() => {
                        api.participante(ws, conversation.id, { tipo: 'agent', id: a.id })
                        setAdd(false)
                      }}
                    >
                      <Broto color={a.cor} agentId={a.id} expression={a.expressao} size={22} />
                      <span className="linha-rotulo">{a.nome}</span>
                      <span className="espaco" />
                      <Icon name="mais" size={14} />
                    </button>
                  ))
                ) : (
                  <p className="painel-linha discreto">{t('chat.panel.allIn')}</p>
                )
              ) : (
                <button type="button" className="painel-linha" onClick={() => setAdd(true)}>
                  <Icon name="mais" size={16} />
                  <span className="linha-rotulo">{t('chat.panel.addAgent')}</span>
                </button>
              )}
            </div>
            <p className="painel-grupo-titulo">{t('chat.panel.permissions')}</p>
            <div className="painel-grupo">
              <button type="button" className="painel-linha" onClick={() => setPermissions(true)}>
                <Icon name="escudo" size={16} />
                <span className="linha-rotulo">{t('chat.panel.advancedPermissions')}</span>
                <span className="linha-valor">{permissionSummary(conversation)}</span>
                <Icon name="direita" size={14} />
              </button>
            </div>
            <p className="painel-grupo-titulo">{t('chat.panel.people', { n: people.length })}</p>
            <div className="painel-grupo">
              {people.map((p) => (
                <div key={p.id} className="painel-linha">
                  <span className="avatar-pessoa pequeno">{initial(p.nome)}</span>
                  <span className="linha-rotulo">{p.nome}</span>
                  <span className="linha-valor">{ROLE_NAME[p.cargo]}</span>
                </div>
              ))}
            </div>
          </div>
          {permissions && (
            <ChannelPermissions conversation={conversation} onClose={() => setPermissions(false)} />
          )}
        </>
      )}
    </SidePanel>
  )
}
