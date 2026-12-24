import type { Access } from '@broto/types'
import { type Key, t } from '../../common/i18n'

const PHRASES: Record<string, { ler?: Key; escrever: Key }> = {
  arquivos: { ler: 'newAgent.can.files.read', escrever: 'newAgent.can.files.write' },
  comandos: { ler: 'newAgent.can.commands.read', escrever: 'newAgent.can.commands.write' },
  web: { ler: 'newAgent.can.web.read', escrever: 'newAgent.can.web.write' },
  tarefas: { ler: 'newAgent.can.tasks.read', escrever: 'newAgent.can.tasks.write' },
  memoria: { ler: 'newAgent.can.memory.read', escrever: 'newAgent.can.memory.write' },
  computador: { ler: 'newAgent.can.computer.read', escrever: 'newAgent.can.computer.write' },
  cofre: { ler: 'newAgent.can.vault.read', escrever: 'newAgent.can.vault.write' },
  wiki: { ler: 'newAgent.can.wiki.read', escrever: 'newAgent.can.wiki.write' },
  conversas: { ler: 'newAgent.can.conversations.read', escrever: 'newAgent.can.conversations.write' },
  gestao: { ler: 'newAgent.can.management.read', escrever: 'newAgent.can.management.write' },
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
    if (access !== 'nenhum' && f) {
      canAlready.push(t(access === 'escrever' ? f.escrever : (f.ler ?? f.escrever)))
    } else if (g.id === 'comandos') {
      notYet.push(t('newAgent.not.terminal'))
    }
    if (g.id === 'cofre' && access !== 'escrever') notYet.push(t('newAgent.not.vault'))
  }
  return { jaPode: canAlready, aindaNao: notYet }
}
