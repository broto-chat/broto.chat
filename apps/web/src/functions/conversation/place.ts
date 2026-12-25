import type { Message } from '@broto/types'
import { t } from '../../common/i18n'

export const my = (m: Message, eu: string) => m.autorTipo === 'person' && m.autorId === eu

export function firstNew(messages: Message[], unread: number, eu: string): string | null {
  if (unread <= 0) return null
  let miss = unread
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i] as Message
    if (my(m, eu)) continue
    miss--
    if (miss === 0) return i === 0 ? null : m.id
  }
  return null
}

export function spokeWho(names: string[]): string {
  const single = [...new Set(names.filter(Boolean))]
  if (single.length <= 1) return single.join('')
  if (single.length === 2) return t('chat.who.two', { a: single[0] as string, b: single[1] as string })
  return t('chat.who.more', { a: single[0] as string, n: single.length - 1 })
}

export function marked(m: Message, personName: string): boolean {
  const names = [personName, personName.split(' ')[0] ?? '']
    .filter(Boolean)
    .map((n) => n.toLowerCase().replace(/\s+/g, ''))
  if (!names.length) return false
  return [...m.texto.matchAll(/@([\p{L}\d_-]+)/gu)].some((x) => names.includes((x[1] ?? '').toLowerCase()))
}

export interface Arrivals {
  n: number
  quem: string
  marcaram: boolean
}

export function arrivalsSummary(
  fresh: Message[],
  nameOf: (m: Message) => string,
  personName: string,
): Arrivals {
  return {
    n: fresh.length,
    quem: spokeWho(fresh.map(nameOf)),
    marcaram: fresh.some((m) => marked(m, personName)),
  }
}

export function buttonLabel(c: Arrivals, responseEnd: boolean): { texto: string; aria: string } {
  if (responseEnd) return { texto: t('chat.jump.endOfReply'), aria: t('chat.jump.endOfReplyLabel') }
  if (!c.n) return { texto: '', aria: t('chat.jump.latest') }
  const account = t(c.n === 1 ? 'chat.jump.new.one' : 'chat.jump.new.other', { n: c.n })
  const detail = c.marcaram ? t('chat.jump.mentioned') : c.quem
  return {
    texto: account,
    aria: `${t('chat.jump.latest')}: ${account}${detail ? `, ${detail}` : ''}`,
  }
}

export function placeAnnouncement(n: number, whoMarked: string | null): string {
  if (whoMarked) return t('chat.arrived.mentionedBy', { quem: whoMarked })
  if (!n) return ''
  return t(n === 1 ? 'chat.arrived.one' : 'chat.arrived.other', { n })
}

export function decideScroll(p: {
  noFim: boolean
  lendoResposta: boolean
  minha: boolean
  deAgente: boolean
  alturaUltima: number
  visivel: number
  jaAbriu?: boolean
}): 'fim' | 'inicio' | 'fica' {
  if (p.minha) return 'fim'
  if (!p.noFim || p.lendoResposta) return 'fica'
  if (p.deAgente && !p.jaAbriu && p.alturaUltima > p.visivel - 24) return 'inicio'
  return 'fim'
}

export function keepAtEnd(el: { scrollTop: number; scrollHeight: number } | null, atEnd: boolean) {
  if (el && atEnd) el.scrollTop = el.scrollHeight
}
