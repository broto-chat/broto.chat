import type { GithubAppState } from '../../client/api'

export function githubRow(state: GithubAppState['estado'] | undefined) {
  if (!state || state === 'instalado') return null
  if (state === 'erro')
    return {
      status: 'settings.github.badge.problem',
      action: 'settings.apps.github.fix',
      tone: 'erro',
    } as const
  if (state === 'criado')
    return {
      status: 'settings.apps.github.needsInstall',
      action: 'settings.apps.github.install',
      tone: 'atencao',
    } as const
  return {
    status: 'settings.apps.github.notCreated',
    action: 'settings.apps.github.create',
    tone: 'atencao',
  } as const
}
