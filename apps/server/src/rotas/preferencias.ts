import { z } from 'zod'
import type { Contexto } from '../http/contexto'
import { corpo } from '../http/pedido'

export function rotas({ w, db }: Contexto) {
  w.get('/preferences', (c) => c.json(db.preferencias(c.get('workspace').id, c.get('pessoa').id)))

  w.put('/preferences', async (c) => {
    const hora = z.string().regex(/^\d{2}:\d{2}$/)
    const b = await corpo(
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
          silencio: z.object({ de: hora, ate: hora }).nullable(),
        }),
        conversas: z.object({
          fixadas: z.array(z.string()).max(500),
          silenciadas: z.array(z.string()).max(500),
          arquivadas: z.array(z.string()).max(2000),
        }),
      }),
    )
    return c.json(db.definePreferencias(c.get('workspace').id, c.get('pessoa').id, b))
  })
}
