import { typeCatalogs } from '@broto/types'
import { agent } from './en/agent'
import { client } from './en/client'
import { common } from './en/common'
import { conversation } from './en/conversation'
import { inbox } from './en/inbox'
import { library } from './en/library'
import { meetings } from './en/meetings'
import { newAgent } from './en/newAgent'
import { primitives } from './en/primitives'
import { settings } from './en/settings'
import { settingsAccount } from './en/settingsAccount'
import { settingsAddAccount } from './en/settingsAddAccount'
import { settingsAi } from './en/settingsAi'
import { settingsApps } from './en/settingsApps'
import { settingsAppsSub } from './en/settingsAppsSub'
import { settingsAutonomy } from './en/settingsAutonomy'
import { settingsClaude } from './en/settingsClaude'
import { settingsCodex } from './en/settingsCodex'
import { settingsComputer } from './en/settingsComputer'
import { settingsDefaults } from './en/settingsDefaults'
import { settingsExamples } from './en/settingsExamples'
import { settingsGithub } from './en/settingsGithub'
import { settingsHistory } from './en/settingsHistory'
import { settingsIndex } from './en/settingsIndex'
import { settingsLocalModels } from './en/settingsLocalModels'
import { settingsLocalServer } from './en/settingsLocalServer'
import { settingsMachines } from './en/settingsMachines'
import { settingsMachinesSub } from './en/settingsMachinesSub'
import { settingsNotch } from './en/settingsNotch'
import { settingsOverview } from './en/settingsOverview'
import { settingsPage } from './en/settingsPage'
import { settingsPair } from './en/settingsPair'
import { settingsPeople } from './en/settingsPeople'
import { settingsRoles } from './en/settingsRoles'
import { settingsSecurity } from './en/settingsSecurity'
import { settingsServer } from './en/settingsServer'
import { settingsSso } from './en/settingsSso'
import { settingsTeam } from './en/settingsTeam'
import { settingsUsageSection } from './en/settingsUsageSection'
import { settingsWhereItRuns } from './en/settingsWhereItRuns'
import { shell } from './en/shell'
import { team } from './en/team'
import { work } from './en/work'

export const en = {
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
  ...typeCatalogs.en,
} as const
