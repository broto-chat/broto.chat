import type { Contexto } from '../http/contexto'
import { tr } from '../http/idioma'

export function rotas({ app, db, apps }: Contexto) {
  app.get('/api/oauth/callback', async (c) => {
    const estado = c.req.query('state') ?? ''
    const codigo = c.req.query('code')
    const antes = db.conexaoPorEstadoOAuth(estado)
    const destino = (ws: string, q: string) => c.redirect(`/w/${ws}/ajustes/apps?${q}`)
    if (!antes) return c.text(tr(c, 'Sign-in expired. Go back to broto.chat and try to connect again.'), 400)
    if (!codigo) {
      const msg = c.req.query('error_description') ?? c.req.query('error') ?? 'sign-in canceled'
      db.atualizaConexao(antes.id, { estado: 'precisa-entrar', erro: msg.slice(0, 300), oauthEstado: null })
      return destino(antes.workspaceId, `erro=${encodeURIComponent(msg)}`)
    }
    try {
      const ligada = await apps.terminaEntrada(estado, codigo)
      db.registra({
        workspaceId: ligada.workspaceId,
        tipo: 'conexao.ligada',
        atorTipo: 'sistema',
        atorId: null,
        resumo: `Connected ${ligada.nome}`,
        dados: { conexaoId: ligada.id },
      })
      return destino(ligada.workspaceId, `conectado=${ligada.id}`)
    } catch (erro) {
      const msg = (erro as Error).message.slice(0, 300)
      db.atualizaConexao(antes.id, { estado: 'erro', erro: msg })
      return destino(antes.workspaceId, `erro=${encodeURIComponent(msg)}`)
    }
  })
}
