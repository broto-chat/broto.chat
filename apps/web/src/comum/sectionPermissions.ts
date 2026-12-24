import type { Permission } from '@broto/types'

export const SECTION_PERMISSION: Record<string, Permission> = {
  uso: 'custos.ver',
  'ia/uso': 'custos.ver',
  auditoria: 'auditoria.ver',
  contas: 'chaves.ia',
  time: 'agentes.criar',
}
