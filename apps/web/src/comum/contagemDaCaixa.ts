import type { InboxItem } from '@broto/tipos'

export const DA_CAIXA = (i: InboxItem) => i.tipo !== 'entrega' && i.tipo !== 'wiki'

export const pedeVoce = (c: { itens: InboxItem[] } | null, aprovacoes: number) =>
  c ? c.itens.filter((i) => i.pendente).length : aprovacoes

export const naoVistos = (c: { itens: InboxItem[]; vistaEm: number } | null) =>
  c ? c.itens.filter((i) => i.pendente || (i.em > c.vistaEm && DA_CAIXA(i))).length : 0

export const entregasNovas = (c: { itens: InboxItem[]; vistaEm: number } | null) =>
  c ? c.itens.some((i) => i.tipo === 'entrega' && i.em > c.vistaEm) : false
