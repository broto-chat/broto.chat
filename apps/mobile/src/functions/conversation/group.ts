import type { Message } from '@broto/types'
import { type Chave, t } from '@/common/i18n'

export type ConversationItem =
  | { tipo: 'dia'; chave: string; rotulo: string }
  | { tipo: 'mensagem'; chave: string; m: Message; primeira: boolean; ultima: boolean }

const MERGE_MS = 3 * 60_000

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString()

export function dayLabel(ms: number, now = Date.now()) {
  if (sameDay(ms, now)) return t('day.today')
  if (sameDay(ms, now - 86_400_000)) return t('day.yesterday')
  const d = new Date(ms)
  if (now - ms < 6 * 86_400_000) return t(`day.${d.getDay()}` as Chave)
  return t('day.full', {
    d: String(d.getDate()).padStart(2, '0'),
    m: String(d.getMonth() + 1).padStart(2, '0'),
    y: d.getFullYear(),
  })
}

export function group(ms: Message[], now = Date.now()): ConversationItem[] {
  const items: ConversationItem[] = []
  ms.forEach((m, i) => {
    const before = ms[i - 1]
    const after = ms[i + 1]
    if (!before || !sameDay(before.criadoEm, m.criadoEm))
      items.push({ tipo: 'dia', chave: `dia-${m.id}`, rotulo: dayLabel(m.criadoEm, now) })
    const junto = (a: Message | undefined, b: Message | undefined) =>
      !!a &&
      !!b &&
      a.autorTipo === b.autorTipo &&
      a.autorId === b.autorId &&
      a.autorTipo !== 'system' &&
      Math.abs(b.criadoEm - a.criadoEm) < MERGE_MS &&
      sameDay(a.criadoEm, b.criadoEm)
    items.push({ tipo: 'mensagem', chave: m.id, m, primeira: !junto(before, m), ultima: !junto(m, after) })
  })
  return items
}
