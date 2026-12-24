import { next } from '@broto/types/cron'
import { useState } from 'react'
import type { RoutineDetail } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { currentLanguage, useT } from '../../comum/i18n'
import { Broto } from '../../primitivas/Broto'
import { hora, quando } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'

type Vez = { r: RoutineDetail; em: number }

const maisDias = (ts: number, n: number) => {
  const d = new Date(ts)
  d.setDate(d.getDate() + n)
  return d.getTime()
}

export function SemanaRotinas({
  rotinas,
  fuso,
  verLista,
}: {
  rotinas: RoutineDetail[]
  fuso: string
  verLista: () => void
}) {
  const { t } = useT()
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [desvio, setDesvio] = useState(0)
  const agora = Date.now()
  const hoje = new Date().setHours(0, 0, 0, 0)
  const segunda = maisDias(hoje, -((new Date(hoje).getDay() + 6) % 7) + desvio * 7)
  const dias = Array.from({ length: 7 }, (_, i) => maisDias(segunda, i))
  const fim = maisDias(segunda, 7)
  const vezes: Vez[] = []
  for (const r of rotinas) {
    if (r.gatilho !== 'schedule') continue
    const ultima = r.ultimaEm && r.ultimaEm >= segunda && r.ultimaEm < fim ? r.ultimaEm : null
    if (ultima) vezes.push({ r, em: ultima })
    if (!r.ativa) continue
    if (r.quando === 'once') {
      if (r.proximaEm && r.proximaEm >= segunda && r.proximaEm < fim) vezes.push({ r, em: r.proximaEm })
      continue
    }
    let ts = Math.max(segunda, r.criadoEm) - 1
    for (let i = 0; i < 80; i++) {
      try {
        ts = next(r.quando, ts, fuso)
      } catch {
        break
      }
      if (ts >= fim) break
      if (!ultima || Math.abs(ts - ultima) > 12 * 3_600_000) vezes.push({ r, em: ts })
    }
  }
  const falha = rotinas.find((r) => r.ultimoEstado === 'failed' && r.ultimaEm)
  const porEndereco = rotinas.filter((r) => r.gatilho !== 'schedule').map((r) => r.nome)
  const intervalo = new Intl.DateTimeFormat(currentLanguage(), { day: 'numeric', month: 'long' }).formatRange(
    segunda,
    dias[6] as number,
  )
  return (
    <div className="semana">
      <div className="semana-topo">
        <h2>{intervalo}</h2>
        <button
          type="button"
          className="secoes-icone"
          aria-label={t('work.routines.previousWeek')}
          onClick={() => setDesvio((d) => d - 1)}
        >
          <Icone nome="esquerda" tamanho={15} />
        </button>
        <button
          type="button"
          className="secoes-icone"
          aria-label={t('work.routines.nextWeek')}
          onClick={() => setDesvio((d) => d + 1)}
        >
          <Icone nome="direita" tamanho={15} />
        </button>
        {falha?.ultimaEm && (
          <button type="button" className="semana-falha" onClick={verLista}>
            {t('work.routines.weekFailed', { name: falha.nome, when: quando(falha.ultimaEm) })}
          </button>
        )}
      </div>
      <div className="semana-grade">
        {dias.map((d) => {
          const ehHoje = d === hoje
          const data = new Date(d)
          const doDia = vezes.filter((v) => v.em >= d && v.em < maisDias(d, 1)).sort((a, b) => a.em - b.em)
          return (
            <section key={d} className={`semana-coluna ${ehHoje ? 'hoje' : ''}`}>
              <header>
                <span>
                  {ehHoje
                    ? t('work.routines.today')
                    : data.toLocaleDateString(currentLanguage(), { weekday: 'short' }).replace('.', '')}
                </span>
                <strong>{data.getDate()}</strong>
              </header>
              {doDia.map((v) => {
                const a = agentes.find((x) => x.id === v.r.agenteId)
                const falhou = v.em === v.r.ultimaEm && v.r.ultimoEstado === 'failed'
                return (
                  <div
                    key={`${v.r.id}-${v.em}`}
                    className={`semana-item ${v.em < agora ? 'passada' : ''}`}
                    title={`${v.r.nome} · ${a?.nome ?? ''}`}
                  >
                    <time>{hora(v.em)}</time>
                    {a && <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={18} />}
                    <span>{v.r.nome}</span>
                    {falhou && <i role="img" aria-label={t('work.routines.failedLabel')} />}
                  </div>
                )
              })}
            </section>
          )
        })}
      </div>
      <p className="semana-nota">
        {t('work.routines.weekNote')}
        {porEndereco.length > 0 &&
          ` ${t('work.routines.weekNoteWebhook', { names: porEndereco.join(', ') })}`}
      </p>
    </div>
  )
}
