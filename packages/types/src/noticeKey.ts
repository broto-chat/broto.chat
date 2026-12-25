import type { Notice } from './events'

export function noticeKey(a: Notice): string | undefined {
  if (a.tipo === 'aprovacao') return `aprovacoes:${a.aprovacao.id}`
  if (a.tipo === 'mensagem') return `mencoes:${a.conversaId}`
  return undefined
}
