import type { Access } from '@broto/types'
import { type Key, t } from '../../common/i18n'

const PHRASES: Record<string, { read?: Key; write: Key }> = {
  files: { read: 'newAgent.can.files.read', write: 'newAgent.can.files.write' },
  commands: { read: 'newAgent.can.commands.read', write: 'newAgent.can.commands.write' },
  web: { read: 'newAgent.can.web.read', write: 'newAgent.can.web.write' },
  tasks: { read: 'newAgent.can.tasks.read', write: 'newAgent.can.tasks.write' },
  memory: { read: 'newAgent.can.memory.read', write: 'newAgent.can.memory.write' },
  computer: { read: 'newAgent.can.computer.read', write: 'newAgent.can.computer.write' },
  vault: { read: 'newAgent.can.vault.read', write: 'newAgent.can.vault.write' },
  wiki: { read: 'newAgent.can.wiki.read', write: 'newAgent.can.wiki.write' },
  conversations: { read: 'newAgent.can.conversations.read', write: 'newAgent.can.conversations.write' },
  management: { read: 'newAgent.can.management.read', write: 'newAgent.can.management.write' },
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
    } else if (g.id === 'commands') {
      notYet.push(t('newAgent.not.terminal'))
    }
    if (g.id === 'vault' && access !== 'write') notYet.push(t('newAgent.not.vault'))
  }
  return { jaPode: canAlready, aindaNao: notYet }
}
