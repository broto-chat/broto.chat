import type { InboxItem } from '@broto/types'

export const IN_INBOX = (i: InboxItem) => i.tipo !== 'entrega' && i.tipo !== 'wiki'

export const requestYou = (c: { itens: InboxItem[] } | null, approvals: number) =>
  c ? c.itens.filter((i) => i.pendente).length : approvals

export const unseen = (c: { itens: InboxItem[]; vistaEm: number } | null) =>
  c ? c.itens.filter((i) => i.pendente || (i.em > c.vistaEm && IN_INBOX(i))).length : 0

export const newDeliveries = (c: { itens: InboxItem[]; vistaEm: number } | null) =>
  c ? c.itens.some((i) => i.tipo === 'entrega' && i.em > c.vistaEm) : false
