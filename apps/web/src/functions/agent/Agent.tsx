import { agentColor } from '@broto/tokens'
import { agentTabRights } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { agentSituation } from '../../common/agentSituation'
import { type Key, useT } from '../../common/i18n'
import { requestsByAgent } from '../../common/requests'
import { manage, myContext, myPermissions } from '../../common/team'
import { useFetched } from '../../hooks/fetched'
import { useAfter } from '../../hooks/teamPackage'
import { Broto, react } from '../../primitives/Broto'
import { duration, Empty } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { Failure, Skeleton } from '../../primitives/States'
import { AccessTab } from './Access'
import { Appearance } from './Appearance'
import { BrainTab } from './BrainTab'
import { Computer } from './Computer'
import { exportAgent } from './exporting'
import { Instructions } from './Instructions'
import { MemoryTab } from './Memory'
import { AgentRoutines } from './Routines'
import { View } from './View'

const TABS: [string, Key][] = [
  ['visao', 'agent.tabs.overview'],
  ['instrucoes', 'agent.tabs.instructions'],
  ['aparencia', 'agent.tabs.appearance'],
  ['memoria', 'agent.tabs.memory'],
  ['acesso', 'agent.tabs.access'],
  ['cerebro', 'agent.tabs.brain'],
  ['computador', 'agent.tabs.computer'],
  ['rotinas', 'agent.tabs.routines'],
]

export function Agent({ id, aba }: { id: string; aba: string }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const agent = panel?.agentes.find((a) => a.id === id)
  useAfter(() => react(id, 'varre-sala', { prioridade: 'ocioso' }), 600, [id])
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const inbox = useAppState((e) => e.caixa)
  const alive = useAppState((e) => e.execucoes)
  const [menu, setMenu] = useState(false)
  const [confirmFile, setConfirmFile] = useState(false)

  const work = useFetched(() => api.agente(ws, id), [ws, id], {
    aviso: (a) =>
      (a.tipo === 'execucao' && a.execucao.agenteId === id) ||
      (a.tipo === 'rotina' && a.rotina.agenteId === id),
  })
  const routines = work.data?.rotinas

  if (!panel) return null
  if (!agent)
    return (
      <div className="pagina">
        <Empty titulo={t('agent.notFound.title')} texto={t('agent.notFound.text')} />
      </div>
    )

  const chat = async () => {
    const c = panel.conversas.find((x) => x.agenteId === agent.id) ?? (await api.conversaCom(ws, agent.id))
    go(`/w/${ws}/c/${c.id}`)
  }
  const inProgress = Object.values(alive).find((e) => e.agenteId === id && e.estado === 'running')
  const canEdit = manage(panel, eu, agent)
  const rights = agentTabRights(
    eu,
    agent,
    myContext(panel, eu),
    myPermissions(panel),
    panel.workspace.ajustes.principalId ?? null,
  )
  const actsHere = (aba === 'memoria' && rights.memory) || (aba === 'rotinas' && rights.routines)
  const situation = agentSituation(
    agent,
    requestsByAgent(inbox?.itens, panel.aprovacoes).get(agent.id),
    inProgress?.titulo,
  )

  return (
    <div
      className="tm-pagina pf"
      style={{ '--cor-agente': agentColor[agent.cor as keyof typeof agentColor] } as never}
    >
      <header className="pf-topo">
        <span className="pf-broto">
          <Broto
            cor={agent.cor}
            estado={agent.pausado ? 'sleeping' : agent.estado}
            expressao={agent.expressao}
            agenteId={agent.id}
            tamanho={124}
            seguir
            interativo
          />
        </span>
        <div className="pf-linha-nome">
          <div className="pf-textos">
            <button type="button" className="pf-volta" onClick={() => go(`/w/${ws}/equipe`)}>
              <Icon nome="esquerda" tamanho={12} />
              {t('agent.profile.back')}
            </button>
            <h1>{agent.nome}</h1>
            <p>
              <span>{agent.funcao || t('agent.profile.defaultRole')}</span>
              <span aria-hidden="true">·</span>
              <span className={`pf-situacao ${situation.tom}`}>
                {situation.tom !== 'quieto' && <i />}
                {situation.tom === 'ao-vivo'
                  ? t('agent.profile.workingFor', { time: duration(agent.estadoDesde) })
                  : t(situation.chave, { title: situation.titulo ?? '' })}
              </span>
            </p>
          </div>
          <button type="button" className="tm-btn claro" onClick={chat}>
            <Icon nome="conversa" tamanho={15} />
            {t('agent.profile.chat')}
          </button>
          <div className="menu-ancora">
            <button
              type="button"
              className="tm-btn pf-mais"
              aria-label={t('agent.profile.moreActions')}
              onClick={() => {
                setMenu((v) => !v)
                setConfirmFile(false)
              }}
            >
              <Icon nome="pontos" tamanho={17} />
            </button>
            {menu && (
              <div className="menu">
                {canEdit && (
                  <button
                    type="button"
                    onClick={async () => {
                      setMenu(false)
                      await api.mudaAgente(ws, agent.id, { pausado: !agent.pausado })
                    }}
                  >
                    <Icon nome={agent.pausado ? 'play' : 'pausa'} tamanho={15} />{' '}
                    {agent.pausado
                      ? t('agent.profile.resume', { name: agent.nome })
                      : t('agent.profile.pause', { name: agent.nome })}
                  </button>
                )}
                {panel.permissoes.includes('agentes.criar') && (
                  <button
                    type="button"
                    onClick={async () => {
                      setMenu(false)
                      const d = await api.duplica(ws, agent.id)
                      go(`/w/${ws}/a/${d.agente.id}`)
                    }}
                  >
                    <Icon nome="duplicar" tamanho={15} /> {t('agent.profile.duplicate')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMenu(false)
                    exportAgent(agent)
                  }}
                >
                  <Icon nome="download" tamanho={15} /> {t('agent.profile.export')}
                </button>
                {canEdit && (
                  <button
                    type="button"
                    className="perigo"
                    onClick={async () => {
                      if (!confirmFile) {
                        setConfirmFile(true)
                        return
                      }
                      setMenu(false)
                      await api.arquiva(ws, agent.id)
                      go(`/w/${ws}`)
                    }}
                  >
                    <Icon nome="lixo" tamanho={15} />{' '}
                    {confirmFile
                      ? t('agent.profile.archiveConfirm')
                      : t('agent.profile.archive', { name: agent.nome })}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
        <nav className="pf-abas" aria-label={t('agent.tabs.label')}>
          {TABS.map(([k, key]) => (
            <button
              key={k}
              type="button"
              className={aba === k ? 'sel' : ''}
              aria-current={aba === k ? 'page' : undefined}
              onClick={() => go(`/w/${ws}/a/${id}/${k}`)}
            >
              {t(key)}
            </button>
          ))}
        </nav>
      </header>
      <div className="tm-rolagem">
        <div className="pf-corpo">
          {!canEdit && !actsHere && (
            <p className="aviso-faixa pf-largo">
              <Icon nome="cadeado" tamanho={15} /> {t('agent.profile.readOnly', { name: agent.nome })}
            </p>
          )}
          {agent.pausado && (
            <p className="aviso-faixa pf-largo">
              <Icon nome="pausa" tamanho={15} /> {t('agent.profile.pausedBanner', { name: agent.nome })}
              {canEdit && (
                <button
                  type="button"
                  className="link-botao"
                  onClick={() => api.mudaAgente(ws, agent.id, { pausado: false })}
                >
                  {t('agent.profile.resumeShort')}
                </button>
              )}
            </p>
          )}
          {aba === 'visao' && (
            <View
              agente={agent}
              execucoes={work.data?.execucoes}
              rotinas={routines?.length}
              uso={work.data?.uso}
              falhou={work.failed}
              tentar={work.retry}
            />
          )}
          {aba === 'instrucoes' && <Instructions agente={agent} readOnly={!canEdit} />}
          {aba === 'aparencia' && <Appearance agente={agent} readOnly={!canEdit} />}
          {aba === 'memoria' && (
            <MemoryTab agente={agent} review={rights.memory} organize={rights.organize} />
          )}
          {aba === 'acesso' && <AccessTab agente={agent} readOnly={!canEdit} />}
          {aba === 'cerebro' && <BrainTab agente={agent} readOnly={!canEdit} />}
          {aba === 'computador' && <Computer agente={agent} readOnly={!canEdit} />}
          {aba === 'rotinas' &&
            (routines ? (
              <AgentRoutines agente={agent} rotinas={routines} readOnly={!rights.routines} />
            ) : work.failed ? (
              <Failure aoTentar={work.retry} />
            ) : (
              <Skeleton />
            ))}
        </div>
      </div>
    </div>
  )
}
