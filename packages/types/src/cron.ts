import { describeGithubWhen } from './githubRoutine'
import { translate } from './i18n'

type Field = Set<number>

const LIMITS: [number, number][] = [
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12],
  [0, 6],
]

function field(txt: string, [min, max]: [number, number]): Field {
  const r = new Set<number>()
  for (const part of txt.split(',')) {
    const [range, txtStep] = part.split('/')
    const step = txtStep ? Number(txtStep) : 1
    if (!Number.isInteger(step) || step < 1) throw new Error(`invalid step: ${part}`)
    let ini = min
    let end = max
    if (range && range !== '*') {
      const [a, b] = range.split('-')
      ini = Number(a)
      end = b === undefined ? (txtStep ? max : ini) : Number(b)
    }
    if (!Number.isInteger(ini) || !Number.isInteger(end) || ini < min || end > max || ini > end) {
      throw new Error(`valor fora do intervalo: ${part}`)
    }
    for (let v = ini; v <= end; v += step) r.add(v === 7 ? 0 : v)
  }
  return r
}

export function interpret(expr: string): Field[] {
  const parts = expr.trim().split(/\s+/)
  if (parts.length !== 5) throw new Error('use 5 fields: minute hour day month day-of-week')
  return parts.map((p, i) => field(p, LIMITS[i] as [number, number]))
}

export function validate(expr: string): string | null {
  try {
    interpret(expr)
    return null
  } catch (e) {
    return (e as Error).message
  }
}

function timezoneParts(t: number, timezone: string) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    weekday: 'short',
  })
  const p = Object.fromEntries(f.formatToParts(new Date(t)).map((x) => [x.type, x.value]))
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  return {
    minuto: Number(p.minute),
    hora: Number(p.hour),
    dia: Number(p.day),
    mes: Number(p.month),
    semana: days.indexOf(p.weekday ?? 'Sun'),
  }
}

export function next(expr: string, after: number, timezone = 'UTC'): number {
  const [min, hour, day, month, week] = interpret(expr) as [Field, Field, Field, Field, Field]
  const freeDay = day.size === 31
  const freeWeek = week.size === 7
  let t = Math.floor(after / 60_000) * 60_000 + 60_000
  const limit = after + 366 * 24 * 3600_000
  while (t < limit) {
    const p = timezoneParts(t, timezone)
    const okDay =
      freeDay && freeWeek
        ? true
        : freeDay
          ? week.has(p.semana)
          : freeWeek
            ? day.has(p.dia)
            : day.has(p.dia) || week.has(p.semana)
    if (!month.has(p.mes) || !okDay) {
      t += (60 - p.minuto) * 60_000 + (23 - p.hora) * 3600_000
      continue
    }
    if (!hour.has(p.hora)) {
      t += (60 - p.minuto) * 60_000
      continue
    }
    if (min.has(p.minuto)) return t
    t += 60_000
  }
  throw new Error('the expression does not fire within the next year')
}

const DAY_LIST_OR_RANGE = /^[0-7](?:[,-][0-7])+$/

export function explain(expr: string): string {
  const p = expr.trim().split(/\s+/)
  if (p.length !== 5) return expr
  const [m, h, d, month, s] = p
  const hour =
    /^\d+$/.test(h ?? '') && /^\d+$/.test(m ?? '') ? `${h?.padStart(2, '0')}:${m?.padStart(2, '0')}` : null
  if (m?.startsWith('*/') && h === '*') return translate('cron.everyMin', { n: m.slice(2) })
  if (m === '0' && h === '*') return translate('cron.hourly')
  if (!hour) return translate('cron.custom')
  if (d === '*' && month === '*' && s === '*') return translate('cron.daily', { time: hour })
  if (d === '*' && month === '*' && s === '1-5') return translate('cron.weekdays', { time: hour })
  if (d === '*' && month === '*' && /^\d$/.test(s ?? '')) {
    const day = Number(s) % 7
    const key = day === 0 || day === 6 ? 'cron.weeklyWeekend' : 'cron.weekly'
    return translate(key, { day: translate(`cron.day.${day}`), time: hour })
  }
  if (/^\d+$/.test(d ?? '') && month === '*' && s === '*')
    return translate('cron.monthly', { day: d ?? '', time: hour })
  if (d === '*' && month === '*' && s === '0,6') return translate('cron.weekends', { time: hour })
  if (d === '*' && month === '*' && DAY_LIST_OR_RANGE.test(s ?? '')) {
    const days = new Set<number>()
    for (const part of (s ?? '').split(',')) {
      const [a, b] = part.split('-').map(Number)
      for (let i = a ?? 0; i <= (b ?? a ?? 0); i++) days.add(i % 7)
    }
    const list = [...days]
      .sort((x, y) => ((x + 6) % 7) - ((y + 6) % 7))
      .map((i) => translate(`cron.days.${i}`))
    const together =
      list.length > 1
        ? translate('cron.listAnd', { head: list.slice(0, -1).join(', '), last: list.at(-1) ?? '' })
        : (list[0] ?? '')
    return translate('cron.list', { list: together, time: hour })
  }
  return translate('cron.custom')
}

export function describeWhen(routine: { quando: string; gatilho?: string }): string {
  if (routine.gatilho === 'webhook') return translate('routine.whenWebhook')
  if (routine.gatilho === 'github') return describeGithubWhen(routine.quando)
  if (routine.quando === 'once') return translate('routine.whenOnce')
  return explain(routine.quando)
}
