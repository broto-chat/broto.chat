import { type Agent as Ag, type Memory, type Run, screenLocale } from '@broto/types'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { ComQuem } from '../../comum/ComQuem'
import { DetalheExecucao } from '../../comum/DetalheExecucao'
import { type Chave, useT } from '../../comum/i18n'
import { nomeDoModelo } from '../../comum/Modelo'
import { maquinaDoAgente } from '../../comum/maquinas'
import { useCarrega } from '../../ganchos/carga'
import { useMiniaturaDaTela } from '../../ganchos/telaRemota'
import { Broto } from '../../primitivas/Broto'
import { quando } from '../../primitivas/base'
import { AvatarPessoa } from '../../primitivas/Gente'
import { Icone } from '../../primitivas/Icone'
import { Modal } from '../../primitivas/Modal'
import { Texto } from '../../comum/Texto'

const SELO: Partial<Record<Run['estado'], { papel: string; texto: Chave }>> = {
  queued: { papel: 'quieto', texto: 'agent.overview.state.queued' },
  waiting: { papel: 'atencao', texto: 'agent.overview.state.waiting' },
  failed: { papel: 'erro', texto: 'agent.overview.state.failed' },
  stopped: { papel: 'quieto', texto: 'agent.overview.state.stopped' },
}

const ESFORCO: Record<Ag['esforco'], Chave> = {
  low: 'agent.brain.effort.low',
  medium: 'agent.brain.effort.medium',
  high: 'agent.brain.effort.high',
}

export function Visao({
  agente,
  execucoes,
  rotinas,
  uso,
}: {
  agente: Ag
  execucoes: Run[]
  rotinas: number
  uso: { execucoes: number; entrada: number; saida: number }
}) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const vivas = useEstado((e) => e.execucoes)
  const [detalhe, setDetalhe] = useState<string | null>(null)
  const [organiza, setOrganiza] = useState(false)
  const [memorias, setMemorias] = useState<Memory[] | null>(null)
  useCarrega(
    () =>
      api
        .memorias(ws, agente.id)
        .then(setMemorias)
        .catch(() => {}),
    [ws, agente.id],
    { aviso: (a) => a.tipo === 'memoria' && a.memoria.agenteId === agente.id },
  )
  if (!painel) return null
  const agora =
    Object.values(vivas).find((e) => e.agenteId === agente.id && e.estado === 'running') ??
    execucoes.find((e) => e.estado === 'running')
  const recentes = execucoes.filter((e) => e.id !== agora?.id).slice(0, 8)
  const passos = agora?.passos.filter((p) => !p.kit) ?? []
  const maquina = painel.maquinas.find((m) => m.id === maquinaDoAgente(agente, painel.workspace))
  const temTela = maquina?.estado === 'connected' && Boolean(maquina.sistema?.tela)
  const resp = painel.membros.find((m) => m.id === agente.responsavelId)
  const setor = painel.setores.find((s) => s.id === agente.setorId)
  const chefe = painel.agentes.find((a) => a.id === agente.respondeA)
  const ferramentas = ['arquivos', 'comandos', 'web', 'computador']
    .map((id) => painel.grupos.find((g) => g.id === id))
    .filter((g) => g !== undefined)
  const comNivel = (nivel: string) =>
    ferramentas.filter((g) => (agente.acessos[g.id] ?? g.padrao) === nivel).map((g) => g.nome.toLowerCase())
  const escreve = comNivel('escrever')
  const le = comNivel('ler')
  const apps = Object.entries(agente.acessos).filter(
    ([k, v]) => k.startsWith('app:') && v !== 'nenhum',
  ).length
  const acesso =
    [
      escreve.join(', '),
      le.length ? t('agent.overview.readsOnly', { names: le.join(', ') }) : '',
      apps ? plural('agent.overview.apps', apps) : '',
    ]
      .filter(Boolean)
      .join(', ') || t('agent.overview.chatOnly')
  const aba = (a: string) => () => vai(`/w/${ws}/a/${agente.id}/${a}`)
  const abreQuem = () => setOrganiza(true)
  const sobre: { rotulo: string; abre: () => void; valor: React.ReactNode }[] = [
    {
      rotulo: t('agent.overview.owner'),
      abre: abreQuem,
      valor: resp ? (
        <>
          <AvatarPessoa nome={resp.nome} tamanho={18} />
          {resp.id === eu ? t('team.map.you') : resp.nome}
        </>
      ) : (
        t('agent.overview.admins')
      ),
    },
    {
      rotulo: t('agent.overview.sector'),
      abre: abreQuem,
      valor: setor?.nome ?? t('agent.overview.noDepartment'),
    },
    {
      rotulo: t('agent.overview.reportsTo'),
      abre: abreQuem,
      valor: chefe ? (
        <>
          <Broto cor={chefe.cor} agenteId={chefe.id} expressao={chefe.expressao} tamanho={18} />
          {chefe.nome}
        </>
      ) : (
        t('agent.overview.noOne')
      ),
    },
    {
      rotulo: t('agent.overview.model'),
      abre: aba('cerebro'),
      valor: (
        <>
          <Icone nome="chip" tamanho={14} className="pf-ia" />
          {nomeDoModelo(agente.provedor, agente.modelo)} ·{' '}
          {t('agent.overview.effort', { level: t(ESFORCO[agente.esforco]).toLowerCase() })}
        </>
      ),
    },
    {
      rotulo: t('agent.overview.backup'),
      abre: aba('cerebro'),
      valor: agente.reserva
        ? nomeDoModelo(agente.reserva.provedor, agente.reserva.modelo)
        : t('agent.overview.none'),
    },
    {
      rotulo: t('agent.overview.computer'),
      abre: aba('computador'),
      valor: maquina?.nome ?? t('agent.overview.folderOnly'),
    },
    { rotulo: t('agent.overview.access'), abre: aba('acesso'), valor: acesso },
    {
      rotulo: t('agent.overview.memory'),
      abre: aba('memoria'),
      valor: memorias ? plural('agent.overview.memoryItems', memorias.length) : '',
    },
    {
      rotulo: t('agent.overview.routines'),
      abre: aba('rotinas'),
      valor: rotinas || t('agent.overview.none'),
    },
    {
      rotulo: t('agent.overview.week'),
      abre: () => vai(`/w/${ws}/equipe/governanca`),
      valor: `${uso.execucoes} ${t('agent.overview.runs', {
        tokens: (uso.entrada + uso.saida).toLocaleString(screenLocale()),
      })}`,
    },
  ]
  return (
    <div className="pf-grade">
      {detalhe && <DetalheExecucao id={detalhe} fecha={() => setDetalhe(null)} />}
      {organiza && (
        <Modal
          titulo={t('agent.overview.organize', { name: agente.nome })}
          texto={agente.funcao || undefined}
          fecha={() => setOrganiza(false)}
        >
          <ComQuem agente={agente} compacto />
        </Modal>
      )}
      <div className="pf-principal">
        {agora && (
          <section className="pf-cartao">
            <h2>{t('agent.overview.now')}</h2>
            <div className="pf-agora">
              <div className="pf-agora-textos">
                <button type="button" className="pf-agora-titulo" onClick={() => setDetalhe(agora.id)}>
                  {agora.titulo}
                </button>
                {passos.length > 0 && (
                  <>
                    <span className="pf-fraco">{plural('agent.overview.steps.done', passos.length)}</span>
                    <p>{passos.at(-1)?.texto.replace(/`/g, '')}</p>
                  </>
                )}
                <span className="tm-folga" />
                <div className="pf-botoes">
                  {temTela && (
                    <>
                      <button type="button" className="tm-btn" onClick={aba('computador')}>
                        <Icone nome="olho" tamanho={15} />
                        {t('agent.overview.watch')}
                      </button>
                      <button type="button" className="tm-btn" onClick={aba('computador')}>
                        {t('agent.overview.takeOver')}
                      </button>
                    </>
                  )}
                  {agora.conversaId && (
                    <button
                      type="button"
                      className="tm-btn"
                      onClick={() => vai(`/w/${ws}/c/${agora.conversaId}`)}
                    >
                      {t('agent.overview.view')}
                    </button>
                  )}
                </div>
              </div>
              {temTela && maquina && (
                <Miniatura agente={agente} maquinaId={maquina.id} abre={aba('computador')} />
              )}
            </div>
          </section>
        )}
        <section className="pf-cartao recente">
          <h2>{t('agent.overview.recent')}</h2>
          {recentes.length === 0 ? (
            <p className="pf-fraco pf-vazio">{t('agent.overview.nothing')}</p>
          ) : (
            <div>
              {recentes.map((e) => {
                const selo = SELO[e.estado]
                const n = e.passos.filter((p) => !p.kit).length
                return (
                  <button key={e.id} type="button" className="pf-exec" onClick={() => setDetalhe(e.id)}>
                    <strong className="tm-corta">{e.titulo}</strong>
                    {selo && <span className={`pf-selo ${selo.papel}`}>{t(selo.texto)}</span>}
                    <span className="tm-folga" />
                    <small>
                      {quando(e.criadoEm)}
                      {n ? ` · ${plural('agent.overview.steps', n)}` : ''}
                    </small>
                    <Icone nome="direita" tamanho={14} />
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
            <button type="button" className="tm-link pf-pequeno" onClick={aba('instrucoes')}>
              {t('agent.overview.seeInstructions')}
            </button>
          </div>
          <div className="pf-faz">
            {agente.instrucoes ? (
              <Texto texto={agente.instrucoes.slice(0, 600)} />
            ) : (
              <p className="pf-fraco">{t('agent.overview.noInstructions')}</p>
            )}
          </div>
        </section>
        <section className="pf-cartao sobre">
          <h2>{t('agent.overview.about')}</h2>
          <div>
            {sobre.map((s) => (
              <button key={s.rotulo} type="button" className="pf-sobre" onClick={s.abre}>
                <span>{s.rotulo}</span>
                <span>{s.valor}</span>
                <Icone nome="direita" tamanho={13} />
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}

function Miniatura({ agente, maquinaId, abre }: { agente: Ag; maquinaId: string; abre: () => void }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const foto = useMiniaturaDaTela({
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
      {foto ? <img src={foto} alt="" /> : <Esqueleto />}
      <span className="pf-vivo">{t('agent.overview.live')}</span>
    </button>
  )
}

export function Esqueleto() {
  return (
    <span className="pf-esqueleto" aria-hidden="true">
      <i />
      <b />
      <b />
      <b />
    </span>
  )
}
