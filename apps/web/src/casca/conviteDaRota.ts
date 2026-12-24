import { api, ErroApi } from '../cliente/api'
import type { ConviteAberto } from '../cliente/respostas'

export type ConviteDaRota = ConviteAberto | null | 'invalido' | 'semConexao'

export async function buscaConvite(token: string): Promise<Exclude<ConviteDaRota, null>> {
  try {
    const c = await api.convite(token)
    return { token, email: c.email, workspace: c.workspace }
  } catch (e) {
    return e instanceof ErroApi && e.status === 404 ? 'invalido' : 'semConexao'
  }
}

export const conviteAberto = (c: ConviteDaRota): ConviteAberto | undefined =>
  c && typeof c === 'object' ? c : undefined
