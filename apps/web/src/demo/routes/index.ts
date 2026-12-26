import type { Area } from '../server'
import { agentsRoutes as agents } from './agents'
import { aiAccountsRoutes as aiAccounts } from './aiAccounts'
import { approvalsRoutes as approvals } from './approvals'
import { auditRoutes as audit } from './audit'
import { changesRoutes as changes } from './changes'
import { connectionsRoutes as connections } from './connections'
import { conversationsRoutes as conversations } from './conversations'
import { deliveriesRoutes as deliveries } from './deliveries'
import { healthRoutes as health } from './health'
import { housekeepingRoutes as housekeeping } from './housekeeping'
import { inboxRoutes as inbox } from './inbox'
import { integrationsRoutes as integrations } from './integrations'
import { invitesRoutes as invites } from './invites'
import { machinesRoutes as machines } from './machines'
import { meetingsRoutes as meetings } from './meetings'
import { memoriesRoutes as memories } from './memories'
import { messagesRoutes as messages } from './messages'
import { operationRoutes as operation } from './operation'
import { peopleRoutes as people } from './people'
import { preferencesRoutes as preferences } from './preferences'
import { providersRoutes as providers } from './providers'
import { pushRoutes as push } from './push'
import { routinesRoutes as routines } from './routines'
import { runsRoutes as runs } from './runs'
import { scimRoutes as scim } from './scim'
import { skillsRoutes as skills } from './skills'
import { ssoRoutes as sso } from './sso'
import { tasksRoutes as tasks } from './tasks'
import { teamRoutes as team } from './team'
import { teamPackageRoutes as teamPackage } from './teamPackage'
import { usageRoutes as usage } from './usage'
import { vaultRoutes as vault } from './vault'
import { voiceRoutes as voice } from './voice'
import { wikiRoutes as wiki } from './wiki'
import { workspaceRoutes as workspace } from './workspace'

export const AREAS = [
  agents,
  aiAccounts,
  approvals,
  audit,
  changes,
  connections,
  conversations,
  deliveries,
  health,
  housekeeping,
  inbox,
  integrations,
  invites,
  machines,
  meetings,
  memories,
  messages,
  operation,
  people,
  preferences,
  providers,
  push,
  routines,
  runs,
  scim,
  skills,
  sso,
  tasks,
  team,
  teamPackage,
  usage,
  vault,
  voice,
  wiki,
  workspace,
] as const satisfies readonly Area[]
