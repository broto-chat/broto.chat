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
  ['overview', 'agent.tabs.overview'],
  ['instructions', 'agent.tabs.instructions'],
  ['appearance', 'agent.tabs.appearance'],
  ['memory', 'agent.tabs.memory'],
  ['access', 'agent.tabs.access'],
  ['brain', 'agent.tabs.brain'],
  ['computer', 'agent.tabs.computer'],
  ['routines', 'agent.tabs.routines'],
]

export function Agent({ id, tab }: { id: string; tab: string }) {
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
        <Empty title={t('agent.notFound.title')} text={t('agent.notFound.text')} />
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
  const actsHere = (tab === 'memory' && rights.memory) || (tab === 'routines' && rights.routines)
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
            color={agent.cor}
            state={agent.pausado ? 'sleeping' : agent.estado}
            expression={agent.expressao}
            agentId={agent.id}
            size={124}
            follow
            interactive
          />
        </span>
        <div className="pf-linha-nome">
          <div className="pf-textos">
            <button type="button" className="pf-volta" onClick={() => go(`/w/${ws}/team`)}>
              <Icon name="esquerda" size={12} />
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
            <Icon name="conversa" size={15} />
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
              <Icon name="pontos" size={17} />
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
                    <Icon name={agent.pausado ? 'play' : 'pausa'} size={15} />{' '}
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
                    <Icon name="duplicar" size={15} /> {t('agent.profile.duplicate')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMenu(false)
                    exportAgent(agent)
                  }}
                >
                  <Icon name="download" size={15} /> {t('agent.profile.export')}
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
                    <Icon name="lixo" size={15} />{' '}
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
              className={tab === k ? 'sel' : ''}
              aria-current={tab === k ? 'page' : undefined}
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
              <Icon name="cadeado" size={15} /> {t('agent.profile.readOnly', { name: agent.nome })}
            </p>
          )}
          {agent.pausado && (
            <p className="aviso-faixa pf-largo">
              <Icon name="pausa" size={15} /> {t('agent.profile.pausedBanner', { name: agent.nome })}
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
          {tab === 'overview' && (
            <View
              agent={agent}
              runs={work.data?.execucoes}
              routines={routines?.length}
              usage={work.data?.uso}
              failed={work.failed}
              onAttempt={work.retry}
            />
          )}
          {tab === 'instructions' && <Instructions agent={agent} readOnly={!canEdit} />}
          {tab === 'appearance' && <Appearance agent={agent} readOnly={!canEdit} />}
          {tab === 'memory' && <MemoryTab agent={agent} review={rights.memory} organize={rights.organize} />}
          {tab === 'access' && <AccessTab agent={agent} readOnly={!canEdit} />}
          {tab === 'brain' && <BrainTab agent={agent} readOnly={!canEdit} />}
          {tab === 'computer' && <Computer agent={agent} readOnly={!canEdit} />}
          {tab === 'routines' &&
            (routines ? (
              <AgentRoutines agent={agent} routines={routines} readOnly={!rights.routines} />
            ) : work.failed ? (
              <Failure onTry={work.retry} />
            ) : (
              <Skeleton />
            ))}
        </div>
      </div>
    </div>
  )
}
