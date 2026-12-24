import { ApiError, api } from '../cliente/api'
import type { OpenInvite } from '../cliente/responses'

export type ConviteDaRota = OpenInvite | null | 'invalido' | 'semConexao'

export async function buscaConvite(token: string): Promise<Exclude<ConviteDaRota, null>> {
  try {
    const c = await api.convite(token)
    return { token, email: c.email, workspace: c.workspace }
  } catch (e) {
    return e instanceof ApiError && e.status === 404 ? 'invalido' : 'semConexao'
  }
}

export const conviteAberto = (c: ConviteDaRota): OpenInvite | undefined =>
  c && typeof c === 'object' ? c : undefined
