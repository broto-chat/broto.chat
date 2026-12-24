import { ApiError, api } from '../cliente/api'
import type { OpenInvite } from '../cliente/responses'

export type RouteInvite = OpenInvite | null | 'invalido' | 'semConexao'

export async function inviteSearch(token: string): Promise<Exclude<RouteInvite, null>> {
  try {
    const c = await api.convite(token)
    return { token, email: c.email, workspace: c.workspace }
  } catch (e) {
    return e instanceof ApiError && e.status === 404 ? 'invalido' : 'semConexao'
  }
}

export const openInvite = (c: RouteInvite): OpenInvite | undefined =>
  c && typeof c === 'object' ? c : undefined
