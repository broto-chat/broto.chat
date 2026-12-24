import type { RouteContext } from '../http/context'
import { tr } from '../http/language'

export function rotas({ app, db, apps }: RouteContext) {
  app.get('/api/oauth/callback', async (c) => {
    const estado = c.req.query('state') ?? ''
    const codigo = c.req.query('code')
    const antes = db.connectionByOAuthState(estado)
    const destino = (ws: string, q: string) => c.redirect(`/w/${ws}/ajustes/apps?${q}`)
    if (!antes) return c.text(tr(c, 'Sign-in expired. Go back to broto.chat and try to connect again.'), 400)
    if (!codigo) {
      const msg = c.req.query('error_description') ?? c.req.query('error') ?? 'sign-in canceled'
      db.updateConnection(antes.id, { estado: 'needs-login', erro: msg.slice(0, 300), oauthEstado: null })
      return destino(antes.workspaceId, `erro=${encodeURIComponent(msg)}`)
    }
    try {
      const ligada = await apps.finishInput(estado, codigo)
      db.register({
        workspaceId: ligada.workspaceId,
        tipo: 'conexao.ligada',
        atorTipo: 'system',
        atorId: null,
        resumo: `Connected ${ligada.nome}`,
        dados: { conexaoId: ligada.id },
      })
      return destino(ligada.workspaceId, `conectado=${ligada.id}`)
    } catch (erro) {
      const msg = (erro as Error).message.slice(0, 300)
      db.updateConnection(antes.id, { estado: 'error', erro: msg })
      return destino(antes.workspaceId, `erro=${encodeURIComponent(msg)}`)
    }
  })
}
