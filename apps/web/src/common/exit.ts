import { api } from '../client/api'
import { drafts } from '../client/deviceDraft'
import { go } from '../client/route'
import { change, closeWorkspace } from '../client/store'

export async function exitFromAccount(personId: string | undefined, next = '/') {
  await api.sair()
  drafts.apagaDaConta(personId ?? '')
  closeWorkspace()
  change(() => ({ conta: { pessoa: null } }))
  go(next, true)
}
