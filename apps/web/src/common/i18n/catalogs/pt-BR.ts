import { typeCatalogs } from '@broto/types'
import type { en } from './en'
import { agent } from './pt-BR/agent'
import { client } from './pt-BR/client'
import { common } from './pt-BR/common'
import { conversation } from './pt-BR/conversation'
import { inbox } from './pt-BR/inbox'
import { library } from './pt-BR/library'
import { meetings } from './pt-BR/meetings'
import { newAgent } from './pt-BR/newAgent'
import { primitives } from './pt-BR/primitives'
import { settings } from './pt-BR/settings'
import { settingsAccount } from './pt-BR/settingsAccount'
import { settingsAddAccount } from './pt-BR/settingsAddAccount'
import { settingsAi } from './pt-BR/settingsAi'
import { settingsApps } from './pt-BR/settingsApps'
import { settingsAppsSub } from './pt-BR/settingsAppsSub'
import { settingsAutonomy } from './pt-BR/settingsAutonomy'
import { settingsClaude } from './pt-BR/settingsClaude'
import { settingsCodex } from './pt-BR/settingsCodex'
import { settingsComputer } from './pt-BR/settingsComputer'
import { settingsDefaults } from './pt-BR/settingsDefaults'
import { settingsExamples } from './pt-BR/settingsExamples'
import { settingsGithub } from './pt-BR/settingsGithub'
import { settingsHistory } from './pt-BR/settingsHistory'
import { settingsIndex } from './pt-BR/settingsIndex'
import { settingsLocalModels } from './pt-BR/settingsLocalModels'
import { settingsLocalServer } from './pt-BR/settingsLocalServer'
import { settingsMachines } from './pt-BR/settingsMachines'
import { settingsMachinesSub } from './pt-BR/settingsMachinesSub'
import { settingsNotch } from './pt-BR/settingsNotch'
import { settingsOverview } from './pt-BR/settingsOverview'
import { settingsPage } from './pt-BR/settingsPage'
import { settingsPair } from './pt-BR/settingsPair'
import { settingsPeople } from './pt-BR/settingsPeople'
import { settingsRoles } from './pt-BR/settingsRoles'
import { settingsSecurity } from './pt-BR/settingsSecurity'
import { settingsServer } from './pt-BR/settingsServer'
import { settingsSso } from './pt-BR/settingsSso'
import { settingsTeam } from './pt-BR/settingsTeam'
import { settingsUsageSection } from './pt-BR/settingsUsageSection'
import { settingsWhereItRuns } from './pt-BR/settingsWhereItRuns'
import { shell } from './pt-BR/shell'
import { team } from './pt-BR/team'
import { work } from './pt-BR/work'

export const ptBR: Record<keyof typeof en, string> = {
  ...settings,
  ...settingsAddAccount,
  ...settingsApps,
  ...settingsAutonomy,
  ...settingsRoles,
  ...settingsClaude,
  ...settingsCodex,
  ...settingsComputer,
  ...settingsAccount,
  ...settingsExamples,
  ...settingsGithub,
  ...settingsHistory,
  ...settingsIndex,
  ...settingsMachines,
  ...settingsLocalModels,
  ...settingsNotch,
  ...settingsWhereItRuns,
  ...settingsDefaults,
  ...settingsPage,
  ...settingsPair,
  ...settingsPeople,
  ...settingsSecurity,
  ...settingsLocalServer,
  ...settingsSso,
  ...settingsTeam,
  ...settingsUsageSection,
  ...settingsOverview,
  ...library,
  ...inbox,
  ...shell,
  ...client,
  ...common,
  ...conversation,
  ...newAgent,
  ...primitives,
  ...meetings,
  ...work,
  ...settingsAppsSub,
  ...settingsAi,
  ...settingsMachinesSub,
  ...settingsServer,
  ...agent,
  ...team,
  ...typeCatalogs['pt-BR'],
}
