import { traduz } from './i18n'

type Campo = Set<number>

const LIMITES: [number, number][] = [
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12],
  [0, 6],
]

function campo(txt: string, [min, max]: [number, number]): Campo {
  const r = new Set<number>()
  for (const parte of txt.split(',')) {
    const [faixa, passoTxt] = parte.split('/')
    const passo = passoTxt ? Number(passoTxt) : 1
    if (!Number.isInteger(passo) || passo < 1) throw new Error(`invalid step: ${parte}`)
    let ini = min
    let fim = max
    if (faixa && faixa !== '*') {
      const [a, b] = faixa.split('-')
      ini = Number(a)
      fim = b === undefined ? (passoTxt ? max : ini) : Number(b)
    }
    if (!Number.isInteger(ini) || !Number.isInteger(fim) || ini < min || fim > max || ini > fim) {
      throw new Error(`valor fora do intervalo: ${parte}`)
    }
    for (let v = ini; v <= fim; v += passo) r.add(v === 7 ? 0 : v)
  }
  return r
}

export function interpreta(expr: string): Campo[] {
  const partes = expr.trim().split(/\s+/)
  if (partes.length !== 5) throw new Error('use 5 fields: minute hour day month day-of-week')
  return partes.map((p, i) => campo(p, LIMITES[i] as [number, number]))
}

export function valida(expr: string): string | null {
  try {
    interpreta(expr)
    return null
  } catch (e) {
    return (e as Error).message
  }
}

function partesNoFuso(t: number, fuso: string) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: fuso,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    weekday: 'short',
  })
  const p = Object.fromEntries(f.formatToParts(new Date(t)).map((x) => [x.type, x.value]))
  const dias = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  return {
    minuto: Number(p.minute),
    hora: Number(p.hour),
    dia: Number(p.day),
    mes: Number(p.month),
    semana: dias.indexOf(p.weekday ?? 'Sun'),
  }
}

export function proxima(expr: string, depois: number, fuso = 'UTC'): number {
  const [min, hora, dia, mes, semana] = interpreta(expr) as [Campo, Campo, Campo, Campo, Campo]
  const diaLivre = dia.size === 31
  const semanaLivre = semana.size === 7
  let t = Math.floor(depois / 60_000) * 60_000 + 60_000
  const limite = depois + 366 * 24 * 3600_000
  while (t < limite) {
    const p = partesNoFuso(t, fuso)
    const diaOk =
      diaLivre && semanaLivre
        ? true
        : diaLivre
          ? semana.has(p.semana)
          : semanaLivre
            ? dia.has(p.dia)
            : dia.has(p.dia) || semana.has(p.semana)
    if (!mes.has(p.mes) || !diaOk) {
      t += (60 - p.minuto) * 60_000 + (23 - p.hora) * 3600_000
      continue
    }
    if (!hora.has(p.hora)) {
      t += (60 - p.minuto) * 60_000
      continue
    }
    if (min.has(p.minuto)) return t
    t += 60_000
  }
  throw new Error('the expression does not fire within the next year')
}

const LISTA_OU_FAIXA_DE_DIAS = /^[0-7](?:[,-][0-7])+$/

export function descreve(expr: string): string {
  const p = expr.trim().split(/\s+/)
  if (p.length !== 5) return expr
  const [m, h, d, mes, s] = p
  const hora =
    /^\d+$/.test(h ?? '') && /^\d+$/.test(m ?? '') ? `${h?.padStart(2, '0')}:${m?.padStart(2, '0')}` : null
  if (m?.startsWith('*/') && h === '*') return traduz('cron.everyMin', { n: m.slice(2) })
  if (m === '0' && h === '*') return traduz('cron.hourly')
  if (!hora) return traduz('cron.custom')
  if (d === '*' && mes === '*' && s === '*') return traduz('cron.daily', { time: hora })
  if (d === '*' && mes === '*' && s === '1-5') return traduz('cron.weekdays', { time: hora })
  if (d === '*' && mes === '*' && /^\d$/.test(s ?? ''))
    return traduz('cron.weekly', { day: traduz(`cron.day.${Number(s) % 7}`), time: hora })
  if (/^\d+$/.test(d ?? '') && mes === '*' && s === '*')
    return traduz('cron.monthly', { day: d ?? '', time: hora })
  if (d === '*' && mes === '*' && s === '0,6') return traduz('cron.weekends', { time: hora })
  if (d === '*' && mes === '*' && LISTA_OU_FAIXA_DE_DIAS.test(s ?? '')) {
    const dias = new Set<number>()
    for (const parte of (s ?? '').split(',')) {
      const [a, b] = parte.split('-').map(Number)
      for (let i = a ?? 0; i <= (b ?? a ?? 0); i++) dias.add(i % 7)
    }
    const lista = [...dias].sort((x, y) => ((x + 6) % 7) - ((y + 6) % 7)).map((i) => traduz(`cron.days.${i}`))
    const juntos =
      lista.length > 1
        ? traduz('cron.listAnd', { head: lista.slice(0, -1).join(', '), last: lista.at(-1) ?? '' })
        : (lista[0] ?? '')
    return traduz('cron.list', { list: juntos, time: hora })
  }
  return traduz('cron.custom')
}
