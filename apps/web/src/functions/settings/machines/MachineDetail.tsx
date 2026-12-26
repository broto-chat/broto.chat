import type { HealthResponse, Machine } from '@broto/types'
import { useState } from 'react'
import { api } from '../../../client/api'
import { useAppState } from '../../../client/store'
import { useT } from '../../../common/i18n'
import { Broto } from '../../../primitives/Broto'
import { Button, when } from '../../../primitives/base'
import { Icon } from '../../../primitives/Icon'
import type { MachineRecord } from './MachineCard'

const longDuration = (s: number) =>
  s >= 86_400
    ? `${Math.floor(s / 86_400)} d`
    : s >= 3600
      ? `${Math.floor(s / 3600)} h`
      : `${Math.floor(s / 60)} min`

export function MachineDetail({
  maquina: m,
  pode,
  saude: health,
  registro: record,
}: {
  maquina: Machine
  pode: boolean
  saude: HealthResponse | null
  registro: MachineRecord | null
}) {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const [msg, setMsg] = useState('')
  const [remove, setRemove] = useState(false)
  const enabled = m.estado === 'connected'
  const agentName = (id: string | null) => agents.find((a) => a.id === id)
  return (
    <div className="maquina-detalhe">
      <p className="discreto pequeno">
        {!enabled
          ? t('settings.machines.health.off')
          : health
            ? `${t('settings.machines.health.upFor', { tempo: longDuration(health.ligadaHa) })} · ${plural('settings.machines.health.screens', health.telas)}`
            : t('settings.machines.health.reading')}
      </p>
      <p className="campo-rotulo">{t('settings.machines.log.title')}</p>
      {!record ? (
        <p className="discreto pequeno">{t('settings.machines.log.loading')}</p>
      ) : record.ordens.length === 0 ? (
        <p className="discreto pequeno">{t('settings.machines.log.empty')}</p>
      ) : (
        <ul className="historico-rotina registro-maquina">
          {record.ordens.slice(0, 25).map((o) => {
            const a = agentName(o.agenteId)
            return (
              <li key={`${o.em}-${o.resumo}`}>
                {a ? (
                  <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={20} />
                ) : (
                  <Icon nome="computador" tamanho={14} />
                )}
                <span className="item-textos">
                  <span className="item-nome">{o.resumo}</span>
                  <span className={`item-sub ${o.ok ? '' : 'papel-texto-erro'}`}>
                    {a?.nome ?? t('settings.machines.log.system')} · {when(o.em)} ·{' '}
                    {o.ms < 1000 ? `${o.ms} ms` : `${(o.ms / 1000).toFixed(1)} s`}
                    {o.ok ? '' : ` · ${o.erro ?? t('settings.machines.log.failed')}`}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {record && record.eventos.length > 0 && (
        <>
          <p className="campo-rotulo">{t('settings.machines.log.events')}</p>
          <ul className="historico-rotina">
            {record.eventos.slice(0, 10).map((e) => (
              <li key={e.id}>
                <Icon
                  nome={
                    e.tipo === 'maquina.desligou'
                      ? 'falhou'
                      : e.tipo === 'maquina.ligou'
                        ? 'feito'
                        : 'historico'
                  }
                  tamanho={14}
                />
                <span className="item-textos">
                  <span className="item-nome">{e.resumo}</span>
                  <span className="item-sub">{when(e.criadoEm)}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {msg && <p className="papel-texto-pronto pequeno">{msg}</p>}
      {pode && (
        <div className="linha">
          {enabled && (
            <Button
              pequeno
              tipo="secundario"
              icone="reiniciar"
              onClick={async () => {
                setMsg('')
                await api.reiniciaMaquina(ws, m.id).catch(() => {})
                setMsg(t('settings.machines.restarting'))
              }}
            >
              {t('settings.machines.restart')}
            </Button>
          )}
          <span className="espaco" />
          <Button
            pequeno
            tipo={remove ? 'perigo' : 'fantasma'}
            icone="lixo"
            onClick={() => {
              if (!remove) {
                setRemove(true)
                setTimeout(() => setRemove(false), 3000)
                return
              }
              api.apagaMaquina(ws, m.id)
            }}
          >
            {remove ? t('settings.machines.removeConfirm') : t('settings.machines.remove')}
          </Button>
        </div>
      )}
    </div>
  )
}
