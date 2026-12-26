import { startedSignIn } from '@broto/engine'
import { Failure } from '../failure'
import type { RouteContext } from '../http/context'
import { tr, trError } from '../http/language'
import { keepReason } from '../http/screenNotice'

export function oauthRoutes({ app, db, apps, seguro }: RouteContext) {
  app.get('/api/oauth/callback', async (c) => {
    const state = c.req.query('state') ?? ''
    const code = c.req.query('code')
    const before = db.connectionByOAuthState(state)
    const destination = (ws: string, q: string) => c.redirect(`/w/${ws}/settings/apps?${q}`)
    const failure = (ws: string, text: string) => {
      keepReason(c, text, seguro)
      return destination(ws, 'erro=failed')
    }
    if (!before) return c.text(tr(c, 'Sign-in expired. Go back to broto.chat and try to connect again.'), 400)
    const person = c.get('pessoa')
    if (!person || !db.role(before.workspaceId, person.id) || !startedSignIn(state, person.id))
      return c.text(
        tr(
          c,
          'To finish connecting, sign in to broto.chat in this browser with the account that started it, then reload this page.',
        ),
        person ? 403 : 401,
      )
    if (!code) {
      const msg =
        c.req.query('error') === 'access_denied'
          ? 'The sign-in was canceled.'
          : 'The provider refused the sign-in.'
      db.updateConnection(before.id, { estado: 'needs-login', erro: msg, oauthEstado: null })
      return failure(before.workspaceId, tr(c, msg))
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
      const msg = error instanceof Failure ? error.message.slice(0, 300) : 'The provider refused the sign-in.'
      db.updateConnection(before.id, { estado: 'error', erro: msg })
      return failure(before.workspaceId, error instanceof Failure ? trError(c, error) : tr(c, msg))
    }
  })
}
