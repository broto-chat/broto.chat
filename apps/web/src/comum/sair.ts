import { api } from '../cliente/api'
import { rascunhos } from '../cliente/rascunhoNoAparelho'
import { vai } from '../cliente/rota'
import { fechaWorkspace, muda } from '../cliente/store'

export async function saiDaConta(pessoaId: string | undefined) {
  await api.sair()
  rascunhos.apagaDaConta(pessoaId ?? '')
  fechaWorkspace()
  muda(() => ({ conta: { pessoa: null } }))
  vai('/', true)
}
