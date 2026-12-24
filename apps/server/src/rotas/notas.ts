import { VERSION } from '@broto/config'
import { pessoaDoPedido } from '../auth'
import type { Contexto } from '../http/contexto'
import { tr } from '../http/idioma'
import { ErroPedido } from '../http/pedido'
import { notasDaVersao, notasDesde } from '../notasVersao'
import { comparaVersao } from '../saude'

export function rotas({ app, db }: Contexto) {
  const eu = (c: Parameters<typeof pessoaDoPedido>[0]) => {
    const p = pessoaDoPedido(c, db)
    if (!p) throw new ErroPedido(401, 'Sign in to your account.')
    return p
  }

  app.get('/api/account/release-notes', (c) => {
    const p = eu(c)
    const vistas = db.seenNotes(p.id)
    const vista =
      vistas
        .filter((v) => comparaVersao(v, VERSION) < 0)
        .sort(comparaVersao)
        .at(-1) ?? null
    const desde = notasDesde(vista, VERSION)
    return c.json({
      versao: VERSION,
      desde: vista,
      notas: notasDaVersao(VERSION).map((n) => tr(c, n)),
      ...desde,
      versoes: desde.versoes.map((v) => ({ ...v, notas: v.notas.map((n) => tr(c, n)) })),
      visto: vistas.includes(VERSION),
    })
  })

  app.post('/api/account/release-notes/viewed', (c) => {
    db.seenNoteMark(eu(c).id, VERSION)
    return c.json({ ok: true })
  })
}
