import { appFunction as agent } from './agent/route'
import type { AppFunction } from './appFunction'
import { appFunction as conversation } from './conversation/route'
import { appFunction as inbox } from './inbox/route'
import { appFunction as library } from './library/route'
import { appFunction as meetings } from './meetings/route'
import { appFunction as newAgent } from './new-agent/route'
import { appFunction as settings } from './settings/route'
import { appFunction as team } from './team/route'
import { appFunction as work } from './work/route'

export const FUNCTIONS: AppFunction[] = [
  agent,
  conversation,
  inbox,
  library,
  meetings,
  newAgent,
  settings,
  team,
  work,
]
