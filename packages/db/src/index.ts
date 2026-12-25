import { BaseDatabase } from './base'
import { Agents } from './domains/agents'
import { Approvals } from './domains/approvals'
import { Audit } from './domains/audit'
import { Cards } from './domains/cards'
import { Checks } from './domains/checks'
import { Conversations } from './domains/conversations'
import { Deliveries } from './domains/deliveries'
import { Integrations } from './domains/integrations'
import { Machines } from './domains/machines'
import { Management } from './domains/management'
import { Meetings } from './domains/meetings'
import { People } from './domains/people'
import { Push } from './domains/push'
import { Recordings } from './domains/recordings'
import { Runs } from './domains/runs'
import { Scheduled } from './domains/scheduled'
import { Skills } from './domains/skills'
import { Sso } from './domains/sso'
import { Summaries } from './domains/summaries'
import { Time } from './domains/teamPackage'
import { Vault } from './domains/vault'

export { publicCard as publicaCartao, REJECTED_CARD_NOTICE as AVISO_CARTAO_RECUSADO } from './card'
export { newId as novoId, QUEUE_ORDER as ORDEM_DA_FILA, triggerHash as hashDoGatilho } from './lines'

const DOMAINS = [
  People,
  Sso,
  Time,
  Push,
  Agents,
  Conversations,
  Meetings,
  Scheduled,
  Runs,
  Summaries,
  Management,
  Approvals,
  Deliveries,
  Skills,
  Cards,
  Recordings,
  Machines,
  Vault,
  Integrations,
  Audit,
  Checks,
]

export { NewerDatabaseError } from './base'

export type Db = BaseDatabase &
  People &
  Sso &
  Time &
  Push &
  Agents &
  Conversations &
  Meetings &
  Scheduled &
  Runs &
  Summaries &
  Management &
  Approvals &
  Deliveries &
  Skills &
  Cards &
  Recordings &
  Machines &
  Vault &
  Integrations &
  Audit &
  Checks

class BuiltDb extends BaseDatabase {}

for (const domain of DOMAINS)
  for (const name of Object.getOwnPropertyNames(domain.prototype))
    if (name !== 'constructor')
      Object.defineProperty(
        BuiltDb.prototype,
        name,
        Object.getOwnPropertyDescriptor(domain.prototype, name) ?? {},
      )

type DbConstructor = Omit<typeof BaseDatabase, 'prototype'> & {
  new (path?: string): Db
  prototype: Db
}

export const Db = BuiltDb as DbConstructor
