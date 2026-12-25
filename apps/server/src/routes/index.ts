import type { Area } from '../http/context'
import { accountRoutes as account } from './account'
import { agentsRoutes as agents } from './agents'
import { aiAccountsRoutes as aiAccounts } from './aiAccounts'
import { approvalsRoutes as approvals } from './approvals'
import { auditRoutes as audit } from './audit'
import { changesRoutes as changes } from './changes'
import { claudeCodeRoutes as claudeCode } from './claudeCode'
import { codexRoutes as codex } from './codex'
import { connectionsRoutes as connections } from './connections'
import { conversationsRoutes as conversations } from './conversations'
import { deliveriesRoutes as deliveries } from './deliveries'
import { diskRoutes as disk } from './disk'
import { errorsRoutes as errors } from './errors'
import { eventsRoutes as events } from './events'
import { githubRoutes as github } from './github'
import { healthRoutes as health } from './health'
import { hookRoutes as hook } from './hook'
import { housekeepingRoutes as housekeeping } from './housekeeping'
import { inboxRoutes as inbox } from './inbox'
import { integrationsRoutes as integrations } from './integrations'
import { invitesRoutes as invites } from './invites'
import { machineProgramRoutes as machineProgram } from './machineProgram'
import { machinesRoutes as machines } from './machines'
import { mcpRoutes as mcp } from './mcp'
import { meetingsRoutes as meetings } from './meetings'
import { memoriesRoutes as memories } from './memories'
import { messagesRoutes as messages } from './messages'
import { notesRoutes as notes } from './notes'
import { oauthRoutes as oauth } from './oauth'
import { passwordRoutes as password } from './password'
import { peopleRoutes as people } from './people'
import { preferencesRoutes as preferences } from './preferences'
import { providersRoutes as providers } from './providers'
import { pushRoutes as push } from './push'
import { recordingsRoutes as recordings } from './recordings'
import { routinesRoutes as routines } from './routines'
import { runsRoutes as runs } from './runs'
import { scimRoutes as scim } from './scim'
import { serverRoutes as server } from './server'
import { skillsRoutes as skills } from './skills'
import { ssoRoutes as sso } from './sso'
import { systemRoutes as system } from './system'
import { tasksRoutes as tasks } from './tasks'
import { teamRoutes as team } from './team'
import { teamPackageRoutes as teamPackage } from './teamPackage'
import { telegramRoutes as telegram } from './telegram'
import { triggerRoutes as trigger } from './trigger'
import { usageRoutes as usage } from './usage'
import { v1Routes as v1 } from './v1'
import { vaultRoutes as vault } from './vault'
import { voiceRoutes as voice } from './voice'
import { watchersRoutes as watchers } from './watchers'
import { wikiRoutes as wiki } from './wiki'
import { workspaceRoutes as workspace } from './workspace'

export const AREAS = [
  account,
  agents,
  aiAccounts,
  approvals,
  audit,
  changes,
  claudeCode,
  codex,
  connections,
  conversations,
  deliveries,
  disk,
  errors,
  events,
  github,
  health,
  hook,
  housekeeping,
  inbox,
  integrations,
  invites,
  machineProgram,
  machines,
  mcp,
  meetings,
  memories,
  messages,
  notes,
  oauth,
  password,
  people,
  preferences,
  providers,
  push,
  recordings,
  routines,
  runs,
  scim,
  server,
  skills,
  sso,
  system,
  tasks,
  team,
  teamPackage,
  telegram,
  trigger,
  usage,
  v1,
  vault,
  voice,
  watchers,
  wiki,
  workspace,
] as const satisfies readonly Area[]
