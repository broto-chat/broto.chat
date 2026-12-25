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
  agente,
  execucoes,
  rotinas,
  uso,
  falhou,
  tentar,
}: {
  agente: Ag
  execucoes: Run[] | undefined
  rotinas: number | undefined
  uso: { execucoes: number; entrada: number; saida: number } | undefined
  falhou: boolean
  tentar: () => void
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
        .memorias(ws, agente.id)
        .then(setMemories)
        .catch(() => {}),
    [ws, agente.id],
    { aviso: (a) => a.tipo === 'memoria' && a.memoria.agenteId === agente.id },
  )
  if (!panel) return null
  const now =
    Object.values(alive).find((e) => e.agenteId === agente.id && e.estado === 'running') ??
    execucoes?.find((e) => e.estado === 'running')
  const recent = execucoes?.filter((e) => e.id !== now?.id).slice(0, 8)
  const canTakeOver = panel.permissoes.includes('maquinas.gerenciar') || approve(panel, eu, agente)
  const steps = now?.passos.filter((p) => !p.kit) ?? []
  const machine = panel.maquinas.find((m) => m.id === agentMachine(agente, panel.workspace))
  const hasScreen = machine?.estado === 'connected' && Boolean(machine.sistema?.tela)
  const response = panel.membros.find((m) => m.id === agente.responsavelId)
  const department = panel.setores.find((s) => s.id === agente.setorId)
  const boss = panel.agentes.find((a) => a.id === agente.respondeA)
  const tools = ['arquivos', 'comandos', 'web', ...(machine ? ['computador'] : [])]
    .map((id) => panel.grupos.find((g) => g.id === id))
    .filter((g) => g !== undefined)
  const withLevel = (level: string) =>
    tools.filter((g) => (agente.acessos[g.id] ?? g.padrao) === level).map((g) => g.nome.toLowerCase())
  const write = withLevel('escrever')
  const read = withLevel('ler')
  const apps = Object.entries(agente.acessos).filter(
    ([k, v]) => k.startsWith('app:') && v !== 'nenhum',
  ).length
  const access =
    [
      write.join(', '),
      read.length ? t('agent.overview.readsOnly', { names: read.join(', ') }) : '',
      apps ? plural('agent.overview.apps', apps) : '',
    ]
      .filter(Boolean)
      .join(', ') || t('agent.overview.chatOnly')
  const tab = (a: string) => () => go(`/w/${ws}/a/${agente.id}/${a}`)
  const openWho = () => setOrganize(true)
  const missing = falhou ? t('agent.overview.notLoaded') : ''
  const about: { rotulo: string; abre: () => void; valor: React.ReactNode }[] = [
    {
      rotulo: t('agent.overview.owner'),
      abre: openWho,
      valor: response ? (
        <>
          <AvatarPerson nome={response.nome} tamanho={18} />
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
          <Broto cor={boss.cor} agenteId={boss.id} expressao={boss.expressao} tamanho={18} />
          {boss.nome}
        </>
      ) : (
        t('agent.overview.noOne')
      ),
    },
    {
      rotulo: t('agent.overview.model'),
      abre: tab('cerebro'),
      valor: (
        <>
          <Icon nome="chip" tamanho={14} className="pf-ia" />
          {modelName(agente.provedor, agente.modelo)} ·{' '}
          {t('agent.overview.effort', { level: t(EFFORT[agente.esforco]).toLowerCase() })}
        </>
      ),
    },
    {
      rotulo: t('agent.overview.backup'),
      abre: tab('cerebro'),
      valor: agente.reserva
        ? modelName(agente.reserva.provedor, agente.reserva.modelo)
        : t('agent.overview.none'),
    },
    {
      rotulo: t('agent.overview.computer'),
      abre: tab('computador'),
      valor: machine?.nome ?? t('agent.overview.folderOnly'),
    },
    { rotulo: t('agent.overview.access'), abre: tab('acesso'), valor: access },
    {
      rotulo: t('agent.overview.memory'),
      abre: tab('memoria'),
      valor: memories ? plural('agent.overview.memoryItems', memories.length) : '',
    },
    {
      rotulo: t('agent.overview.routines'),
      abre: tab('rotinas'),
      valor: rotinas === undefined ? missing : rotinas || t('agent.overview.none'),
    },
    {
      rotulo: t('agent.overview.week'),
      abre: () => go(`/w/${ws}/equipe/governanca`),
      valor: uso
        ? `${uso.execucoes} ${t('agent.overview.runs', {
            tokens: (uso.entrada + uso.saida).toLocaleString(screenLocale()),
          })}`
        : missing,
    },
  ]
  return (
    <div className="pf-grade">
      {detail && <RunDetail id={detail} fecha={() => setDetail(null)} />}
      {takingOver && <AgentScreen agent={agente} assumido close={() => setTakingOver(false)} />}
      {organize && (
        <Modal
          titulo={t('agent.overview.organize', { name: agente.nome })}
          texto={agente.funcao || undefined}
          fecha={() => setOrganize(false)}
        >
          <WithWho agente={agente} compacto />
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
                      <button type="button" className="tm-btn" onClick={tab('computador')}>
                        <Icon nome="olho" tamanho={15} />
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
                <Thumbnail agente={agente} maquinaId={machine.id} abre={tab('computador')} />
              )}
            </div>
          </section>
        )}
        <section className="pf-cartao recente">
          <h2>{t('agent.overview.recent')}</h2>
          {!recent ? (
            falhou ? (
              <Failure nivel="h3" aoTentar={tentar} />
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
                    <Icon nome="direita" tamanho={14} />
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
            <h2>{t('agent.overview.does', { name: agente.nome })}</h2>
            <button type="button" className="tm-link pf-pequeno" onClick={tab('instrucoes')}>
              {t('agent.overview.seeInstructions')}
            </button>
          </div>
          <div className="pf-faz">
            {agente.instrucoes ? (
              <TextBlock texto={agente.instrucoes.slice(0, 600)} />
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
                <Icon nome="direita" tamanho={13} />
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}

function Thumbnail({ agente, maquinaId, abre }: { agente: Ag; maquinaId: string; abre: () => void }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const photo = useScreenThumbnail({
    url: api.urlMiniaturaTela(ws, maquinaId, agente.id),
    aCada: 3000,
    temConteudo: async () => true,
  })
  return (
    <button
      type="button"
      className="pf-mini"
      onClick={abre}
      aria-label={t('agent.computer.screenOf', { name: agente.nome })}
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
