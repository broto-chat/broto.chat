import type { Permission } from '@broto/tipos'

export const PERMISSAO_DA_SECAO: Record<string, Permission> = {
  uso: 'custos.ver',
  'ia/uso': 'custos.ver',
  auditoria: 'auditoria.ver',
  contas: 'chaves.ia',
  time: 'agentes.criar',
}
