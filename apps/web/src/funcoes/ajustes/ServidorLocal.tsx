import type { ComputerState } from '@broto/types'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { useReportUpdateRollback } from '../../ganchos/bridge'
import { Button, Interruptor, Segmented, when } from '../../primitivas/base'
import { Icon, type IconName } from '../../primitivas/Icon'
import { Line } from '../../primitivas/Line'
import { type Ponte, VersaoInstalada } from './Computador'
import { deveAvisar, relatoDaVolta } from './versaoDesfeita'

const ICONE_ATIVIDADE: Record<string, IconName> = {
  app: 'computador',
  uso: 'agente',
  servidor: 'terminal',
  copia: 'download',
  atualizacao: 'reiniciar',
  erro: 'aviso',
}

export function Atividade({ e }: { e: ComputerState }) {
  const { t } = useT()
  const painel = useEstado((s) => s.painel)
  const nome = (id?: string) =>
    id ? (painel?.agentes.find((a) => a.id === id)?.nome ?? t('settings.localServer.anAgent')) : ''
  if (!e.atividade.length) return <p className="discreto">{t('settings.localServer.activity.empty')}</p>
  return (
    <ul className="atividade-pc">
      {e.atividade.map((a) => (
        <li key={`${a.em}-${a.texto}`} className={a.tipo === 'erro' ? 'erro' : ''}>
          <Icon nome={ICONE_ATIVIDADE[a.tipo] ?? 'historico'} tamanho={14} />
          <span>
            {a.agente && <strong>{nome(a.agente)} </strong>}
            {a.texto}
          </span>
          <time className="discreto pequeno">{when(a.em)}</time>
        </li>
      ))}
    </ul>
  )
}

export function OApp({ e, pc }: { e: ComputerState; pc: Ponte }) {
  const { t } = useT()
  const [msg, setMsg] = useState('')
  const painel = useEstado((s) => s.painel)
  const wsId = painel?.workspace.id
  const desfeita = e.atualizacao.desfeita
  useReportUpdateRollback(Boolean(wsId && deveAvisar(desfeita)), () => {
    if (!wsId || !desfeita) return
    api
      .relataErro(wsId, relatoDaVolta(desfeita, e.plataforma))
      .then(() => pc.muda({ atualizacao: { desfeitaAvisada: true } }))
      .catch(() => {})
  }, [wsId, desfeita, e.plataforma, pc])
  const tentaDeNovo = async () => {
    if (!desfeita || !pc.tentaAtualizacaoDeNovo) return
    setMsg(t('settings.localServer.downloading'))
    const r = await pc.tentaAtualizacaoDeNovo(desfeita.de)
    setMsg(r.ok ? '' : (r.erro ?? t('settings.localServer.retryFailed')))
  }
  const procura = async () => {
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
  const atualiza = async () => {
    setMsg(t('settings.localServer.downloading'))
    const r = await pc.atualizaAgora()
    if (!r.ok) setMsg(r.erro ?? t('settings.localServer.failed'))
  }
  return (
    <>
      <section className="grupo-ajustes">
        <h3>{t('settings.localServer.version')}</h3>
        <div className="lista-ajustes">
          <VersaoInstalada e={e} />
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
                <Button pequeno tipo="principal" onClick={atualiza}>
                  {t('settings.localServer.updates.now')}
                </Button>
              ) : (
                <Button pequeno onClick={procura}>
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
          {desfeita && (
            <Line
              titulo={t('settings.localServer.undone.title', { de: desfeita.de })}
              texto={t('settings.localServer.undone.hint', { para: desfeita.para })}
            >
              {pc.tentaAtualizacaoDeNovo && (
                <Button pequeno onClick={tentaDeNovo}>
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
