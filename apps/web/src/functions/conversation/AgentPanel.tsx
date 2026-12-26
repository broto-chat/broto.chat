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
  icone,
  rotulo,
  valor,
  onClick,
}: {
  icone: string
  rotulo: string
  valor: ReactNode
  onClick: () => void
}) {
  return (
    <button type="button" className="painel-linha" onClick={onClick}>
      <Icon nome={icone} tamanho={16} />
      <span className="linha-rotulo">{rotulo}</span>
      <span className="espaco" />
      <span className="linha-valor">{valor}</span>
      <Icon nome="direita" tamanho={14} />
    </button>
  )
}

function PanelTop({ titulo, fecha, volta }: { titulo: string; fecha: () => void; volta?: () => void }) {
  const { t } = useT()
  return (
    <header className="painel-topo">
      {volta && (
        <button
          type="button"
          className="conversa-topo-botao"
          aria-label={t('chat.panel.back')}
          onClick={volta}
        >
          <Icon nome="esquerda" tamanho={16} />
        </button>
      )}
      <h2 className="painel-titulo" tabIndex={-1}>
        {titulo}
      </h2>
      <button
        type="button"
        className="conversa-topo-botao"
        aria-label={t('chat.panel.close')}
        onClick={fecha}
      >
        <Icon nome="x" tamanho={16} />
      </button>
    </header>
  )
}

export function AgentPanel({
  agenteId,
  fecha,
  naTela = false,
  entra,
}: {
  agenteId: string
  fecha: () => void
  naTela?: boolean
  entra: boolean
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const agent = panel?.agentes.find((a) => a.id === agenteId)
  const [sub, setSub] = useState<Sub>('raiz')
  useAfter(() => react(agenteId, 'varre-sala', { prioridade: 'ocioso' }), 600, [agenteId])
  const [detail, setDetail] = useState<string | null>(null)

  const profileData = useFetched(() => api.agente(ws, agenteId), [ws, agenteId], {
    aviso: (a) =>
      (a.tipo === 'rotina' && a.rotina.agenteId === agenteId) ||
      (a.tipo === 'execucao' && a.execucao.agenteId === agenteId && a.execucao.estado === 'ready'),
  })
  const memoryList = useFetched(() => api.memorias(ws, agenteId), [ws, agenteId], {
    aviso: (a) => a.tipo === 'memoria' && a.memoria.agenteId === agenteId,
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
    <SidePanel label={agent.nome} onClose={fecha} enter={entra} focus=".painel-titulo" back={DETAILS_BUTTON}>
      {(close) => (
        <>
          <PanelTop
            titulo={sub === 'raiz' ? t('chat.header.details') : t('chat.panel.computer')}
            fecha={close}
            {...(sub !== 'raiz' ? { volta: () => setSub('raiz') } : {})}
          />

          <div className={`painel-rolagem ${sub !== 'raiz' ? 'painel-sub' : ''}`}>
            {sub === 'raiz' && (
              <>
                <CardWithPointer agente={agent} className="painel-quem">
                  <Broto
                    cor={agent.cor}
                    estado={agent.estado}
                    expressao={agent.expressao}
                    agenteId={agent.id}
                    tamanho={64}
                    seguir
                    interativo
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
                    onClick={() => profile('aparencia')}
                  >
                    <Icon nome="lapis" tamanho={16} />
                  </button>
                </CardWithPointer>
                {agent.instrucoes && <p className="painel-sobre">{agent.instrucoes}</p>}
                {agent.atividade && agent.estado !== 'idle' && (
                  <p className="painel-atividade">{agent.atividade}</p>
                )}

                <ScreenThumbnail agente={agent} abre={() => setSub('computador')} />

                {detail && <RunDetail id={detail} fecha={() => setDetail(null)} />}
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
                                nome={e.estado === 'failed' ? 'failed' : 'relogio'}
                                tamanho={15}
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
                      icone="chip"
                      rotulo={t('chat.panel.brain')}
                      valor={modelName(agent.provedor, agent.modelo)}
                      onClick={() => profile('cerebro')}
                    />
                    <Line
                      icone="escudo"
                      rotulo={t('chat.panel.access')}
                      valor={t('chat.panel.accessValue', { n: released, total: panel.grupos.length })}
                      onClick={() => profile('acesso')}
                    />
                    <Line
                      icone="computador"
                      rotulo={t('chat.panel.computer')}
                      valor={machine ? machine.nome : t('chat.panel.folderOnly')}
                      onClick={() => profile('computador')}
                    />
                    <Line
                      icone="memoria"
                      rotulo={t('chat.panel.memory')}
                      valor={
                        memories === undefined
                          ? pending(memoryList.failed)
                          : memories || t('chat.panel.memoryEmpty')
                      }
                      onClick={() => profile('memoria')}
                    />
                    <Line
                      icone="relogio"
                      rotulo={t('chat.panel.routines')}
                      valor={
                        routines
                          ? routines.length || t('chat.panel.routinesNone')
                          : pending(profileData.failed)
                      }
                      onClick={() => profile('rotinas')}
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
                <AgentComputer agente={agent} />
                <p className="painel-grupo-titulo">{t('chat.panel.files')}</p>
                <Computador agente={agent} />
              </>
            )}
          </div>
        </>
      )}
    </SidePanel>
  )
}

export function ChannelPanel({
  conversa,
  participantes,
  entra,
  fecha,
}: {
  conversa: Conv
  participantes: Participant[]
  entra: boolean
  fecha: () => void
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const [add, setAdd] = useState(false)
  const [take, setTake] = useState<string | null>(null)
  const [permissions, setPermissions] = useState(false)
  if (!panel) return null
  const agents = participantes
    .filter((p) => p.tipo === 'agent')
    .map((p) => panel.agentes.find((a) => a.id === p.id))
    .filter((a) => a !== undefined)
  const people = participantes
    .filter((p) => p.tipo === 'person')
    .map((p) => panel.membros.find((m) => m.id === p.id))
    .filter((m) => m !== undefined)
  const outside = panel.agentes.filter((a) => !agents.some((x) => x.id === a.id))
  return (
    <SidePanel
      label={t('chat.panel.channelDetails')}
      onClose={fecha}
      enter={entra}
      focus=".painel-titulo"
      back={DETAILS_BUTTON}
    >
      {(close) => (
        <>
          <PanelTop titulo={t('chat.header.details')} fecha={close} />
          <div className="painel-rolagem">
            <div className="painel-identidade">
              <span className="canal-icone enorme">
                <Icon nome="hash" tamanho={30} />
              </span>
              <h2 className="painel-nome">#{conversa.nome}</h2>
              <p className="discreto centro">{conversa.descricao || t('chat.panel.noDescription')}</p>
            </div>
            <p className="painel-grupo-titulo">{t('chat.panel.agents', { n: agents.length })}</p>
            <div className="painel-grupo">
              {agents.map((a) => (
                <div key={a.id} className="painel-linha">
                  <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={30} />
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
                      api.participante(ws, conversa.id, { tipo: 'agent', id: a.id, remover: true })
                    }}
                  >
                    <Icon nome="x" tamanho={14} />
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
                        api.participante(ws, conversa.id, { tipo: 'agent', id: a.id })
                        setAdd(false)
                      }}
                    >
                      <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={22} />
                      <span className="linha-rotulo">{a.nome}</span>
                      <span className="espaco" />
                      <Icon nome="mais" tamanho={14} />
                    </button>
                  ))
                ) : (
                  <p className="painel-linha discreto">{t('chat.panel.allIn')}</p>
                )
              ) : (
                <button type="button" className="painel-linha" onClick={() => setAdd(true)}>
                  <Icon nome="mais" tamanho={16} />
                  <span className="linha-rotulo">{t('chat.panel.addAgent')}</span>
                </button>
              )}
            </div>
            <p className="painel-grupo-titulo">{t('chat.panel.permissions')}</p>
            <div className="painel-grupo">
              <button type="button" className="painel-linha" onClick={() => setPermissions(true)}>
                <Icon nome="escudo" tamanho={16} />
                <span className="linha-rotulo">{t('chat.panel.advancedPermissions')}</span>
                <span className="linha-valor">{permissionSummary(conversa)}</span>
                <Icon nome="direita" tamanho={14} />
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
          {permissions && <ChannelPermissions conversa={conversa} fecha={() => setPermissions(false)} />}
        </>
      )}
    </SidePanel>
  )
}
