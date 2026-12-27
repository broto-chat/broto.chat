import { type Agent as Ag, type Memory, type Run, screenLocale } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { AgentScreen } from '../../common/AgentScreen'
import { type Key, useT } from '../../common/i18n'
import { modelName } from '../../common/Model'
import { agentMachine } from '../../common/machines'
import { RunDetail } from '../../common/RunDetail'
import { TextBlock } from '../../common/TextBlock'
import { approve } from '../../common/team'
import { WithWho } from '../../common/WithWho'
import { useLoad } from '../../hooks/load'
import { useScreenThumbnail } from '../../hooks/remoteScreen'
import { Broto } from '../../primitives/Broto'
import { when } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { Modal } from '../../primitives/Modal'
import { AvatarPerson } from '../../primitives/People'
import { Failure, Skeleton } from '../../primitives/States'

const BADGE: Partial<Record<Run['estado'], { papel: string; texto: Key }>> = {
  queued: { papel: 'quieto', texto: 'agent.overview.state.queued' },
  waiting: { papel: 'atencao', texto: 'agent.overview.state.waiting' },
  failed: { papel: 'erro', texto: 'agent.overview.state.failed' },
  stopped: { papel: 'quieto', texto: 'agent.overview.state.stopped' },
}

const EFFORT: Record<Ag['esforco'], Key> = {
  low: 'agent.brain.effort.low',
  medium: 'agent.brain.effort.medium',
  high: 'agent.brain.effort.high',
}

export function View({
  agent,
  runs,
  routines,
  usage,
  failed,
  onAttempt,
}: {
  agent: Ag
  runs: Run[] | undefined
  routines: number | undefined
  usage: { execucoes: number; entrada: number; saida: number } | undefined
  failed: boolean
  onAttempt: () => void
}) {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const alive = useAppState((e) => e.execucoes)
  const [detail, setDetail] = useState<string | null>(null)
  const [organize, setOrganize] = useState(false)
  const [takingOver, setTakingOver] = useState(false)
  const [memories, setMemories] = useState<Memory[] | null>(null)
  useLoad(
    () =>
      api
        .memorias(ws, agent.id)
        .then(setMemories)
        .catch(() => {}),
    [ws, agent.id],
    { aviso: (a) => a.tipo === 'memoria' && a.memoria.agenteId === agent.id },
  )
  if (!panel) return null
  const now =
    Object.values(alive).find((e) => e.agenteId === agent.id && e.estado === 'running') ??
    runs?.find((e) => e.estado === 'running')
  const recent = runs?.filter((e) => e.id !== now?.id).slice(0, 8)
  const canTakeOver = panel.permissoes.includes('maquinas.gerenciar') || approve(panel, eu, agent)
  const steps = now?.passos.filter((p) => !p.kit) ?? []
  const machine = panel.maquinas.find((m) => m.id === agentMachine(agent, panel.workspace))
  const hasScreen = machine?.estado === 'connected' && Boolean(machine.sistema?.tela)
  const response = panel.membros.find((m) => m.id === agent.responsavelId)
  const department = panel.setores.find((s) => s.id === agent.setorId)
  const boss = panel.agentes.find((a) => a.id === agent.respondeA)
  const tools = ['files', 'commands', 'web', ...(machine ? ['computer'] : [])]
    .map((id) => panel.grupos.find((g) => g.id === id))
    .filter((g) => g !== undefined)
  const withLevel = (level: string) =>
    tools.filter((g) => (agent.acessos[g.id] ?? g.padrao) === level).map((g) => g.nome.toLowerCase())
  const write = withLevel('write')
  const read = withLevel('read')
  const apps = Object.entries(agent.acessos).filter(([k, v]) => k.startsWith('app:') && v !== 'none').length
  const access =
    [
      write.join(', '),
      read.length ? t('agent.overview.readsOnly', { names: read.join(', ') }) : '',
      apps ? plural('agent.overview.apps', apps) : '',
    ]
      .filter(Boolean)
      .join(', ') || t('agent.overview.chatOnly')
  const tab = (a: string) => () => go(`/w/${ws}/a/${agent.id}/${a}`)
  const openWho = () => setOrganize(true)
  const missing = failed ? t('agent.overview.notLoaded') : ''
  const about: { rotulo: string; abre: () => void; valor: React.ReactNode }[] = [
    {
      rotulo: t('agent.overview.owner'),
      abre: openWho,
      valor: response ? (
        <>
          <AvatarPerson name={response.nome} size={18} />
          {response.id === eu ? t('team.map.you') : response.nome}
        </>
      ) : (
        t('agent.overview.admins')
      ),
    },
    {
      rotulo: t('agent.overview.sector'),
      abre: openWho,
      valor: department?.nome ?? t('agent.overview.noDepartment'),
    },
    {
      rotulo: t('agent.overview.reportsTo'),
      abre: openWho,
      valor: boss ? (
        <>
          <Broto color={boss.cor} agentId={boss.id} expression={boss.expressao} size={18} />
          {boss.nome}
        </>
      ) : (
        t('agent.overview.noOne')
      ),
    },
    {
      rotulo: t('agent.overview.model'),
      abre: tab('brain'),
      valor: (
        <>
          <Icon name="chip" size={14} className="pf-ia" />
          {modelName(agent.provedor, agent.modelo)} ·{' '}
          {t('agent.overview.effort', { level: t(EFFORT[agent.esforco]).toLowerCase() })}
        </>
      ),
    },
    {
      rotulo: t('agent.overview.backup'),
      abre: tab('brain'),
      valor: agent.reserva
        ? modelName(agent.reserva.provedor, agent.reserva.modelo)
        : t('agent.overview.none'),
    },
    {
      rotulo: t('agent.overview.computer'),
      abre: tab('computer'),
      valor: machine?.nome ?? t('agent.overview.folderOnly'),
    },
    { rotulo: t('agent.overview.access'), abre: tab('access'), valor: access },
    {
      rotulo: t('agent.overview.memory'),
      abre: tab('memory'),
      valor: memories ? plural('agent.overview.memoryItems', memories.length) : '',
    },
    {
      rotulo: t('agent.overview.routines'),
      abre: tab('routines'),
      valor: routines === undefined ? missing : routines || t('agent.overview.none'),
    },
    {
      rotulo: t('agent.overview.week'),
      abre: () => go(`/w/${ws}/team/governance`),
      valor: usage
        ? `${usage.execucoes} ${t('agent.overview.runs', {
            tokens: (usage.entrada + usage.saida).toLocaleString(screenLocale()),
          })}`
        : missing,
    },
  ]
  return (
    <div className="pf-grade">
      {detail && <RunDetail id={detail} onClose={() => setDetail(null)} />}
      {takingOver && <AgentScreen agent={agent} assumido close={() => setTakingOver(false)} />}
      {organize && (
        <Modal
          title={t('agent.overview.organize', { name: agent.nome })}
          text={agent.funcao || undefined}
          onClose={() => setOrganize(false)}
        >
          <WithWho agent={agent} compact />
        </Modal>
      )}
      <div className="pf-principal">
        {now && (
          <section className="pf-cartao">
            <h2>{t('agent.overview.now')}</h2>
            <div className="pf-agora">
              <div className="pf-agora-textos">
                <button type="button" className="pf-agora-titulo" onClick={() => setDetail(now.id)}>
                  {now.titulo}
                </button>
                {steps.length > 0 && (
                  <>
                    <span className="pf-fraco">{plural('agent.overview.steps.done', steps.length)}</span>
                    <p>{steps.at(-1)?.texto.replace(/`/g, '')}</p>
                  </>
                )}
                <span className="tm-folga" />
                <div className="pf-botoes">
                  {hasScreen && (
                    <>
                      <button type="button" className="tm-btn" onClick={tab('computer')}>
                        <Icon name="olho" size={15} />
                        {t('agent.overview.watch')}
                      </button>
                      {canTakeOver && (
                        <button type="button" className="tm-btn" onClick={() => setTakingOver(true)}>
                          {t('agent.overview.takeOver')}
                        </button>
                      )}
                    </>
                  )}
                  {now.conversaId && (
                    <button
                      type="button"
                      className="tm-btn"
                      onClick={() => go(`/w/${ws}/c/${now.conversaId}`)}
                    >
                      {t('agent.overview.view')}
                    </button>
                  )}
                </div>
              </div>
              {hasScreen && machine && (
                <Thumbnail agent={agent} machineId={machine.id} onOpen={tab('computer')} />
              )}
            </div>
          </section>
        )}
        <section className="pf-cartao recente">
          <h2>{t('agent.overview.recent')}</h2>
          {!recent ? (
            failed ? (
              <Failure level="h3" onTry={onAttempt} />
            ) : (
              <Skeleton />
            )
          ) : recent.length === 0 ? (
            <p className="pf-fraco pf-vazio">{t('agent.overview.nothing')}</p>
          ) : (
            <div>
              {recent.map((e) => {
                const badge = BADGE[e.estado]
                const n = e.passos.filter((p) => !p.kit).length
                return (
                  <button key={e.id} type="button" className="pf-exec" onClick={() => setDetail(e.id)}>
                    <strong className="tm-corta">{e.titulo}</strong>
                    {badge && <span className={`pf-selo ${badge.papel}`}>{t(badge.texto)}</span>}
                    <span className="tm-folga" />
                    <small>
                      {when(e.criadoEm)}
                      {n ? ` · ${plural('agent.overview.steps', n)}` : ''}
                    </small>
                    <Icon name="direita" size={14} />
                  </button>
                )
              })}
            </div>
          )}
        </section>
      </div>
      <div className="pf-lado">
        <section className="pf-cartao">
          <div className="pf-titulo">
            <h2>{t('agent.overview.does', { name: agent.nome })}</h2>
            <button type="button" className="tm-link pf-pequeno" onClick={tab('instructions')}>
              {t('agent.overview.seeInstructions')}
            </button>
          </div>
          <div className="pf-faz">
            {agent.instrucoes ? (
              <TextBlock text={agent.instrucoes.slice(0, 600)} />
            ) : (
              <p className="pf-fraco">{t('agent.overview.noInstructions')}</p>
            )}
          </div>
        </section>
        <section className="pf-cartao sobre">
          <h2>{t('agent.overview.about')}</h2>
          <div>
            {about.map((s) => (
              <button key={s.rotulo} type="button" className="pf-sobre" onClick={s.abre}>
                <span>{s.rotulo}</span>
                <span>{s.valor}</span>
                <Icon name="direita" size={13} />
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}

function Thumbnail({ agent, machineId, onOpen }: { agent: Ag; machineId: string; onOpen: () => void }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const photo = useScreenThumbnail({
    url: api.urlMiniaturaTela(ws, machineId, agent.id),
    aCada: 3000,
    temConteudo: async () => true,
  })
  return (
    <button
      type="button"
      className="pf-mini"
      onClick={onOpen}
      aria-label={t('agent.computer.screenOf', { name: agent.nome })}
    >
      {photo ? <img src={photo} alt="" /> : <ViewSkeleton />}
      <span className="pf-vivo">{t('agent.overview.live')}</span>
    </button>
  )
}

export function ViewSkeleton() {
  return (
    <span className="pf-esqueleto" aria-hidden="true">
      <i />
      <b />
      <b />
      <b />
    </span>
  )
}
