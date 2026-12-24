import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { body } from '../http/request'

export function preferencesRoutes({ w, db }: RouteContext) {
  w.get('/preferences', (c) => c.json(db.preferences(c.get('workspace').id, c.get('pessoa').id)))

  w.put('/preferences', async (c) => {
    const hour = z.string().regex(/^\d{2}:\d{2}$/)
    const b = await body(
      c,
      z.object({
        notificacoes: z.object({
          navegador: z.boolean(),
          email: z.boolean(),
          tipos: z.object({
            aprovacoes: z.boolean(),
            mencoes: z.boolean(),
            falhas: z.boolean(),
            entregas: z.boolean(),
          }),
          silencio: z.object({ de: hour, ate: hour }).nullable(),
        }),
        conversas: z.object({
          fixadas: z.array(z.string()).max(500),
          silenciadas: z.array(z.string()).max(500),
          arquivadas: z.array(z.string()).max(2000),
        }),
      }),
    )
    return c.json(db.setPreferences(c.get('workspace').id, c.get('pessoa').id, b))
  })
}
