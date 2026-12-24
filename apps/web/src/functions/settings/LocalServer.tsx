import type { ComputerState } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { useEstado } from '../../client/store'
import { useT } from '../../common/i18n'
import { useReportUpdateRollback } from '../../hooks/bridge'
import { Button, Interruptor, Segmented, when } from '../../primitives/base'
import { Icon, type IconName } from '../../primitives/Icon'
import { Line } from '../../primitives/Line'
import { type Bridge, InstalledVersion } from './Computer'
import { rollbackReport, shouldNotify } from './undoneVersion'

const ACTIVITY_ICON: Record<string, IconName> = {
  app: 'computador',
  uso: 'agente',
  servidor: 'terminal',
  copia: 'download',
  atualizacao: 'reiniciar',
  erro: 'aviso',
}

export function Activity({ e }: { e: ComputerState }) {
  const { t } = useT()
  const panel = useEstado((s) => s.painel)
  const name = (id?: string) =>
    id ? (panel?.agentes.find((a) => a.id === id)?.nome ?? t('settings.localServer.anAgent')) : ''
  if (!e.atividade.length) return <p className="discreto">{t('settings.localServer.activity.empty')}</p>
  return (
    <ul className="atividade-pc">
      {e.atividade.map((a) => (
        <li key={`${a.em}-${a.texto}`} className={a.tipo === 'erro' ? 'erro' : ''}>
          <Icon nome={ACTIVITY_ICON[a.tipo] ?? 'historico'} tamanho={14} />
          <span>
            {a.agente && <strong>{name(a.agente)} </strong>}
            {a.texto}
          </span>
          <time className="discreto pequeno">{when(a.em)}</time>
        </li>
      ))}
    </ul>
  )
}

export function OApp({ e, pc }: { e: ComputerState; pc: Bridge }) {
  const { t } = useT()
  const [msg, setMsg] = useState('')
  const panel = useEstado((s) => s.painel)
  const wsId = panel?.workspace.id
  const undone = e.atualizacao.desfeita
  useReportUpdateRollback(Boolean(wsId && shouldNotify(undone)), () => {
    if (!wsId || !undone) return
    api
      .relataErro(wsId, rollbackReport(undone, e.plataforma))
      .then(() => pc.muda({ atualizacao: { desfeitaAvisada: true } }))
      .catch(() => {})
  }, [wsId, undone, e.plataforma, pc])
  const retry = async () => {
    if (!undone || !pc.tentaAtualizacaoDeNovo) return
    setMsg(t('settings.localServer.downloading'))
    const r = await pc.tentaAtualizacaoDeNovo(undone.de)
    setMsg(r.ok ? '' : (r.erro ?? t('settings.localServer.retryFailed')))
  }
  const lookup = async () => {
    setMsg(t('settings.localServer.searching'))
    const r = await pc.procuraAtualizacao()
    setMsg(
      r.erro
        ? t('settings.localServer.searchFailed', { erro: r.erro })
        : r.versao
          ? t('settings.localServer.versionReady', { versao: r.versao })
          : t('settings.localServer.upToDate'),
    )
  }
  const update = async () => {
    setMsg(t('settings.localServer.downloading'))
    const r = await pc.atualizaAgora()
    if (!r.ok) setMsg(r.erro ?? t('settings.localServer.failed'))
  }
  return (
    <>
      <section className="grupo-ajustes">
        <h3>{t('settings.localServer.version')}</h3>
        <div className="lista-ajustes">
          <InstalledVersion e={e} />
          <Line
            titulo={t('settings.localServer.updates.title')}
            texto={
              e.atualizacao.disponivel
                ? t('settings.localServer.versionReady', { versao: e.atualizacao.disponivel })
                : e.atualizacao.ultimaVerificacao
                  ? t('settings.localServer.updates.checked', {
                      quando: when(e.atualizacao.ultimaVerificacao),
                    })
                  : t('settings.localServer.updates.never')
            }
          >
            <span className="linha">
              {e.atualizacao.disponivel ? (
                <Button pequeno tipo="principal" onClick={update}>
                  {t('settings.localServer.updates.now')}
                </Button>
              ) : (
                <Button pequeno onClick={lookup}>
                  {t('settings.localServer.updates.check')}
                </Button>
              )}
            </span>
          </Line>
          <Line titulo={t('settings.localServer.auto.title')} texto={t('settings.localServer.auto.hint')}>
            <Interruptor
              rotulo={t('settings.localServer.auto.label')}
              ligado={e.atualizacao.automatica}
              muda={(v) => pc.muda({ atualizacao: { automatica: v } })}
            />
          </Line>
          <Line
            titulo={t('settings.localServer.channel.title')}
            texto={
              (e.atualizacao.canal ?? 'estavel') === 'beta'
                ? t('settings.localServer.channel.beta')
                : t('settings.localServer.channel.stable')
            }
          >
            <Segmented
              rotulo={t('settings.localServer.channel.title')}
              valor={e.atualizacao.canal ?? 'estavel'}
              opcoes={[
                { valor: 'estavel', texto: t('settings.localServer.channel.optStable') },
                { valor: 'beta', texto: t('settings.localServer.channel.optBeta') },
              ]}
              muda={(v) => pc.muda({ atualizacao: { canal: v } })}
            />
          </Line>
          {undone && (
            <Line
              titulo={t('settings.localServer.undone.title', { de: undone.de })}
              texto={t('settings.localServer.undone.hint', { para: undone.para })}
            >
              {pc.tentaAtualizacaoDeNovo && (
                <Button pequeno onClick={retry}>
                  {t('settings.localServer.undone.retry')}
                </Button>
              )}
            </Line>
          )}
        </div>
        {msg && (
          <p className="discreto pequeno" role="status">
            {msg}
          </p>
        )}
      </section>
      <section className="grupo-ajustes">
        <h3>{t('settings.localServer.where.title')}</h3>
        <div className="lista-ajustes">
          <Line
            titulo={
              e.modo === 'local'
                ? t('settings.localServer.where.local')
                : e.modo === 'nuvem'
                  ? t('settings.localServer.where.cloud')
                  : t('settings.localServer.where.server')
            }
            texto={e.modo === 'local' ? t('settings.localServer.where.localHint') : e.endereco}
          >
            <Button pequeno onClick={() => pc.trocaModo()}>
              {t('settings.localServer.where.switch')}
            </Button>
          </Line>
        </div>
      </section>
    </>
  )
}
