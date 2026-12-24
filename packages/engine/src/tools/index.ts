import { browserTools as browser } from './browser'
import { codeTools as code } from './code'
import { commandsTools as commands } from './commands'
import type { Tool } from './common'
import { contractToolsTools as contractTools } from './contractTools'
import { conversationsTools as conversations } from './conversations'
import { filesTools as files } from './files'
import { housekeepingTools as housekeeping } from './housekeeping'
import { managementTools as management } from './management'
import { memoryTools as memory } from './memory'
import { processesTools as processes } from './processes'
import { resultTools as result } from './result'
import { screenTools as screen } from './screen'
import { tasksTools as tasks } from './tasks'
import { vaultTools as vault } from './vault'
import { webTools as web } from './web'
import { wikiTools as wiki } from './wiki'

export const GROUPS: readonly (readonly Tool[])[] = [
  files,
  commands,
  contractTools,
  processes,
  web,
  tasks,
  result,
  conversations,
  memory,
  wiki,
  screen,
  vault,
  browser,
  code,
  management,
  housekeeping,
]
