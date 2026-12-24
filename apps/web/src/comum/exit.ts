import { api } from '../cliente/api'
import { drafts } from '../cliente/deviceDraft'
import { go } from '../cliente/route'
import { change, closeWorkspace } from '../cliente/store'

export async function exitFromAccount(personId: string | undefined) {
  await api.sair()
  drafts.apagaDaConta(personId ?? '')
  closeWorkspace()
  change(() => ({ conta: { pessoa: null } }))
  go('/', true)
}
