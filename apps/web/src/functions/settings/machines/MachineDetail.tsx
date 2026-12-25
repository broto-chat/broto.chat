import type { BrotoEvent, HealthResponse, Machine, RegisteredOrder } from '@broto/types'
import { useState } from 'react'
import { api } from '../../../client/api'
import { useAppState } from '../../../client/store'
import { useT } from '../../../common/i18n'
import { useLoad } from '../../../hooks/load'
import { Broto } from '../../../primitives/Broto'
import { Button, when } from '../../../primitives/base'
import { Icon } from '../../../primitives/Icon'

function Meter({ rotulo, parte, texto }: { rotulo: string; parte: number; texto: string }) {
  const p = Math.max(0, Math.min(100, parte * 100))
  return (
    <div className="medidor">
      <span className="medidor-rotulo">{rotulo}</span>
      <span className={`barra-uso ${p >= 85 ? 'quase' : ''}`} aria-hidden="true">
        <span style={{ width: `${p}%` }} />
      </span>
      <span className="discreto pequeno medidor-texto">{texto}</span>
    </div>
  )
}

const longDuration = (s: number) =>
  s >= 86_400
    ? `${Math.floor(s / 86_400)} d`
    : s >= 3600
      ? `${Math.floor(s / 3600)} h`
      : `${Math.floor(s / 60)} min`

export function MachineDetail({ maquina: m, pode }: { maquina: Machine; pode: boolean }) {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [record, setRecord] = useState<{ eventos: BrotoEvent[]; ordens: RegisteredOrder[] } | null>(null)
  const [msg, setMsg] = useState('')
  const [remove, setRemove] = useState(false)
  const enabled = m.estado === 'connected'
  useLoad(
    (alive) => {
      if (enabled)
        api
          .saudeMaquina(ws, m.id)
          .then((x) => alive() && setHealth(x))
          .catch(() => {})
      api
        .registroMaquina(ws, m.id)
        .then((x) => alive() && setRecord(x))
        .catch(() => {})
    },
    [ws, m.id, enabled],
    { aCada: 5000 },
  )
  const agentName = (id: string | null) => agents.find((a) => a.id === id)
  return (
    <div className="maquina-detalhe">
      {enabled ? (
        health ? (
          <div className="medidores">
            <Meter
              rotulo={t('settings.machines.health.cpu')}
              parte={health.carga}
              texto={`${Math.round(health.carga * 100)}%`}
            />
            <Meter
              rotulo={t('settings.machines.health.memory')}
              parte={health.memoriaUsadaMb / health.memoriaMb}
              texto={t('settings.machines.health.ofGb', {
                usado: (health.memoriaUsadaMb / 1024).toFixed(1),
                total: (health.memoriaMb / 1024).toFixed(0),
              })}
            />
            {health.disco && (
              <Meter
                rotulo={t('settings.machines.health.disk')}
                parte={health.disco.usadoGb / health.disco.totalGb}
                texto={t('settings.machines.health.ofGb', {
                  usado: health.disco.usadoGb.toFixed(0),
                  total: health.disco.totalGb.toFixed(0),
                })}
              />
            )}
            <p className="discreto pequeno">
              {t('settings.machines.health.upFor', { tempo: longDuration(health.ligadaHa) })} ·{' '}
              {plural('settings.machines.health.screens', health.telas)}
            </p>
          </div>
        ) : (
          <p className="discreto pequeno">{t('settings.machines.health.reading')}</p>
        )
      ) : (
        <p className="discreto pequeno">{t('settings.machines.health.off')}</p>
      )}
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
