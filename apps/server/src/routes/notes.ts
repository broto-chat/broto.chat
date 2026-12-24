import { VERSION } from '@broto/config'
import { requestPerson } from '../auth'
import { compareVersion } from '../health'
import type { RouteContext } from '../http/context'
import { tr } from '../http/language'
import { RequestError } from '../http/request'
import { notesSince, versionNotes } from '../versionNotes'

export function notesRoutes({ app, db }: RouteContext) {
  const eu = (c: Parameters<typeof requestPerson>[0]) => {
    const p = requestPerson(c, db)
    if (!p) throw new RequestError(401, 'Sign in to your account.')
    return p
  }

  app.get('/api/account/release-notes', (c) => {
    const p = eu(c)
    const seenList = db.seenNotes(p.id)
    const seen =
      seenList
        .filter((v) => compareVersion(v, VERSION) < 0)
        .sort(compareVersion)
        .at(-1) ?? null
    const since = notesSince(seen, VERSION)
    return c.json({
      versao: VERSION,
      desde: seen,
      notas: versionNotes(VERSION).map((n) => tr(c, n)),
      ...since,
      versoes: since.versoes.map((v) => ({ ...v, notas: v.notas.map((n) => tr(c, n)) })),
      visto: seenList.includes(VERSION),
    })
  })

  app.post('/api/account/release-notes/viewed', (c) => {
    db.seenNoteMark(eu(c).id, VERSION)
    return c.json({ ok: true })
  })
}
