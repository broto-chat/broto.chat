import type { BrotoEvent, HealthResponse, Machine, RegisteredOrder } from '@broto/tipos'
import { useState } from 'react'
import { api } from '../../../cliente/api'
import { useEstado } from '../../../cliente/store'
import { useT } from '../../../comum/i18n'
import { useCarrega } from '../../../ganchos/carga'
import { Broto } from '../../../primitivas/Broto'
import { Botao, quando } from '../../../primitivas/base'
import { Icone } from '../../../primitivas/Icone'

function Medidor({ rotulo, parte, texto }: { rotulo: string; parte: number; texto: string }) {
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

const duracaoLonga = (s: number) =>
  s >= 86_400
    ? `${Math.floor(s / 86_400)} d`
    : s >= 3600
      ? `${Math.floor(s / 3600)} h`
      : `${Math.floor(s / 60)} min`

export function DetalheMaquina({ maquina: m, pode }: { maquina: Machine; pode: boolean }) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [saude, setSaude] = useState<HealthResponse | null>(null)
  const [registro, setRegistro] = useState<{ eventos: BrotoEvent[]; ordens: RegisteredOrder[] } | null>(null)
  const [msg, setMsg] = useState('')
  const [remover, setRemover] = useState(false)
  const ligada = m.estado === 'connected'
  useCarrega(
    (vivo) => {
      if (ligada)
        api
          .saudeMaquina(ws, m.id)
          .then((x) => vivo() && setSaude(x))
          .catch(() => {})
      api
        .registroMaquina(ws, m.id)
        .then((x) => vivo() && setRegistro(x))
        .catch(() => {})
    },
    [ws, m.id, ligada],
    { aCada: 5000 },
  )
  const nomeAgente = (id: string | null) => agentes.find((a) => a.id === id)
  return (
    <div className="maquina-detalhe">
      {ligada ? (
        saude ? (
          <div className="medidores">
            <Medidor
              rotulo={t('settings.machines.health.cpu')}
              parte={saude.carga}
              texto={`${Math.round(saude.carga * 100)}%`}
            />
            <Medidor
              rotulo={t('settings.machines.health.memory')}
              parte={saude.memoriaUsadaMb / saude.memoriaMb}
              texto={t('settings.machines.health.ofGb', {
                usado: (saude.memoriaUsadaMb / 1024).toFixed(1),
                total: (saude.memoriaMb / 1024).toFixed(0),
              })}
            />
            {saude.disco && (
              <Medidor
                rotulo={t('settings.machines.health.disk')}
                parte={saude.disco.usadoGb / saude.disco.totalGb}
                texto={t('settings.machines.health.ofGb', {
                  usado: saude.disco.usadoGb.toFixed(0),
                  total: saude.disco.totalGb.toFixed(0),
                })}
              />
            )}
            <p className="discreto pequeno">
              {t('settings.machines.health.upFor', { tempo: duracaoLonga(saude.ligadaHa) })} ·{' '}
              {plural('settings.machines.health.screens', saude.telas)}
            </p>
          </div>
        ) : (
          <p className="discreto pequeno">{t('settings.machines.health.reading')}</p>
        )
      ) : (
        <p className="discreto pequeno">{t('settings.machines.health.off')}</p>
      )}
      <p className="campo-rotulo">{t('settings.machines.log.title')}</p>
      {!registro ? (
        <p className="discreto pequeno">{t('settings.machines.log.loading')}</p>
      ) : registro.ordens.length === 0 ? (
        <p className="discreto pequeno">{t('settings.machines.log.empty')}</p>
      ) : (
        <ul className="historico-rotina registro-maquina">
          {registro.ordens.slice(0, 25).map((o) => {
            const a = nomeAgente(o.agenteId)
            return (
              <li key={`${o.em}-${o.resumo}`}>
                {a ? (
                  <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={20} />
                ) : (
                  <Icone nome="computador" tamanho={14} />
                )}
                <span className="item-textos">
                  <span className="item-nome">{o.resumo}</span>
                  <span className={`item-sub ${o.ok ? '' : 'papel-texto-erro'}`}>
                    {a?.nome ?? t('settings.machines.log.system')} · {quando(o.em)} ·{' '}
                    {o.ms < 1000 ? `${o.ms} ms` : `${(o.ms / 1000).toFixed(1)} s`}
                    {o.ok ? '' : ` · ${o.erro ?? t('settings.machines.log.failed')}`}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {registro && registro.eventos.length > 0 && (
        <>
          <p className="campo-rotulo">{t('settings.machines.log.events')}</p>
          <ul className="historico-rotina">
            {registro.eventos.slice(0, 10).map((e) => (
              <li key={e.id}>
                <Icone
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
                  <span className="item-sub">{quando(e.criadoEm)}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {msg && <p className="papel-texto-pronto pequeno">{msg}</p>}
      {pode && (
        <div className="linha">
          {ligada && (
            <Botao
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
            </Botao>
          )}
          <span className="espaco" />
          <Botao
            pequeno
            tipo={remover ? 'perigo' : 'fantasma'}
            icone="lixo"
            onClick={() => {
              if (!remover) {
                setRemover(true)
                setTimeout(() => setRemover(false), 3000)
                return
              }
              api.apagaMaquina(ws, m.id)
            }}
          >
            {remover ? t('settings.machines.removeConfirm') : t('settings.machines.remove')}
          </Botao>
        </div>
      )}
    </div>
  )
}
