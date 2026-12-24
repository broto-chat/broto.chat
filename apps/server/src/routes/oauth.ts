import type { RouteContext } from '../http/context'
import { tr } from '../http/language'

export function oauthRoutes({ app, db, apps }: RouteContext) {
  app.get('/api/oauth/callback', async (c) => {
    const state = c.req.query('state') ?? ''
    const code = c.req.query('code')
    const before = db.connectionByOAuthState(state)
    const destination = (ws: string, q: string) => c.redirect(`/w/${ws}/ajustes/apps?${q}`)
    if (!before) return c.text(tr(c, 'Sign-in expired. Go back to broto.chat and try to connect again.'), 400)
    if (!code) {
      const msg = c.req.query('error_description') ?? c.req.query('error') ?? 'sign-in canceled'
      db.updateConnection(before.id, { estado: 'needs-login', erro: msg.slice(0, 300), oauthEstado: null })
      return destination(before.workspaceId, `erro=${encodeURIComponent(msg)}`)
    }
    try {
      const enabled = await apps.finishInput(state, code)
      db.register({
        workspaceId: enabled.workspaceId,
        tipo: 'conexao.ligada',
        atorTipo: 'system',
        atorId: null,
        resumo: `Connected ${enabled.nome}`,
        dados: { conexaoId: enabled.id },
      })
      return destination(enabled.workspaceId, `conectado=${enabled.id}`)
    } catch (error) {
      const msg = (error as Error).message.slice(0, 300)
      db.updateConnection(before.id, { estado: 'error', erro: msg })
      return destination(before.workspaceId, `erro=${encodeURIComponent(msg)}`)
    }
  })
}
