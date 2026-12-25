import type { Access } from '@broto/types'
import { type Key, t } from '../../common/i18n'

const PHRASES: Record<string, { read?: Key; write: Key }> = {
  arquivos: { read: 'newAgent.can.files.read', write: 'newAgent.can.files.write' },
  comandos: { read: 'newAgent.can.commands.read', write: 'newAgent.can.commands.write' },
  web: { read: 'newAgent.can.web.read', write: 'newAgent.can.web.write' },
  tarefas: { read: 'newAgent.can.tasks.read', write: 'newAgent.can.tasks.write' },
  memoria: { read: 'newAgent.can.memory.read', write: 'newAgent.can.memory.write' },
  computador: { read: 'newAgent.can.computer.read', write: 'newAgent.can.computer.write' },
  cofre: { read: 'newAgent.can.vault.read', write: 'newAgent.can.vault.write' },
  wiki: { read: 'newAgent.can.wiki.read', write: 'newAgent.can.wiki.write' },
  conversas: { read: 'newAgent.can.conversations.read', write: 'newAgent.can.conversations.write' },
  gestao: { read: 'newAgent.can.management.read', write: 'newAgent.can.management.write' },
}

export interface AccessGroup {
  id: string
  nome: string
  padrao: Access
}

export interface HowItStarts {
  jaPode: string[]
  aindaNao: string[]
}

export function howItStarts(
  groups: AccessGroup[],
  settings?: Record<string, Access> | undefined,
): HowItStarts {
  const canAlready: string[] = []
  const notYet: string[] = [t('newAgent.not.apps')]
  for (const g of groups) {
    const access = settings?.[g.id] ?? g.padrao
    const f = PHRASES[g.id]
    if (access !== 'none' && f) {
      canAlready.push(t(access === 'write' ? f.write : (f.read ?? f.write)))
    } else if (g.id === 'comandos') {
      notYet.push(t('newAgent.not.terminal'))
    }
    if (g.id === 'cofre' && access !== 'write') notYet.push(t('newAgent.not.vault'))
  }
  return { jaPode: canAlready, aindaNao: notYet }
}
