import { installedCodex } from '@broto/config'
import { z } from 'zod'
import { environmentFor } from '../composition/aiAccounts'
import type { RouteContext } from '../http/context'
import { body, RequestError } from '../http/request'
import { SECRETS } from '../keys'

export function providersRoutes({ w, cfg, db, cifra, chaves, carregaChaves, ambiente, exige }: RouteContext) {
  w.get('/providers', async (c) => {
    const ws = c.get('workspace')
    const saved = db.secretNames(ws.id)
    const ollamaUrl = chaves.get(`${ws.id}:OLLAMA_URL`) || cfg.OLLAMA_URL
    const ollama = await fetch(`${ollamaUrl}/api/tags`, { signal: AbortSignal.timeout(800) })
      .then((r) => (r.ok ? (r.json() as Promise<{ models?: { name: string }[] }>) : null))
      .catch(() => null)
    const claude = Bun.which(cfg.CLAUDE_BIN)
    const environment: Record<string, string | undefined> = environmentFor(db, ambiente, chaves, ws.id)
    return c.json({
      segredos: SECRETS.map((n) => ({
        nome: n,
        guardado: saved.includes(n),
        noAmbiente: Boolean(environment[n]),
      })),
      ollama: { url: ollamaUrl, ligado: Boolean(ollama), modelos: ollama?.models?.map((m) => m.name) ?? [] },
      claudeCode: { instalado: Boolean(claude) },
      codex: { instalado: installedCodex(cfg) },
    })
  })

  w.put('/secrets/:nome', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const n = c.req.param('nome')
    if (!SECRETS.includes(n as (typeof SECRETS)[number])) throw new RequestError(400, 'Unknown secret.')
    const b = await body(c, z.object({ valor: z.string().trim().min(1).max(2000) }))
    db.saveSecret(ws.id, n, await cifra.cifra(b.valor))
    await carregaChaves(ws.id)
    db.register({
      workspaceId: ws.id,
      tipo: 'segredo.salvo',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Saved ${n}`,
      dados: {},
    })
    return c.json({ ok: true })
  })

  w.delete('/secrets/:nome', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const n = c.req.param('nome')
    if (!SECRETS.includes(n as (typeof SECRETS)[number])) throw new RequestError(400, 'Unknown secret.')
    db.deleteSecret(ws.id, n)
    await carregaChaves(ws.id)
    db.register({
      workspaceId: ws.id,
      tipo: 'segredo.apagado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Deleted ${n}`,
      dados: {},
    })
    return c.json({ ok: true })
  })
}
