import { codexInstalado } from '@broto/config'
import { z } from 'zod'
import { SEGREDOS } from '../chaves'
import type { Contexto } from '../http/contexto'
import { corpo, ErroPedido } from '../http/pedido'

export function rotas({ w, cfg, db, cifra, chaves, carregaChaves, ambiente, exige }: Contexto) {
  w.get('/provedores', async (c) => {
    const ws = c.get('workspace')
    const guardados = db.nomesDeSegredos(ws.id)
    const ollamaUrl = chaves.get(`${ws.id}:OLLAMA_URL`) || cfg.OLLAMA_URL
    const ollama = await fetch(`${ollamaUrl}/api/tags`, { signal: AbortSignal.timeout(800) })
      .then((r) => (r.ok ? (r.json() as Promise<{ models?: { name: string }[] }>) : null))
      .catch(() => null)
    const claude = Bun.which(cfg.CLAUDE_BIN)
    return c.json({
      segredos: SEGREDOS.map((n) => ({
        nome: n,
        guardado: guardados.includes(n),
        noAmbiente: Boolean(ambiente[n]),
      })),
      ollama: { url: ollamaUrl, ligado: Boolean(ollama), modelos: ollama?.models?.map((m) => m.name) ?? [] },
      claudeCode: { instalado: Boolean(claude) },
      codex: { instalado: codexInstalado(cfg) },
    })
  })

  w.put('/segredos/:nome', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const n = c.req.param('nome')
    if (!SEGREDOS.includes(n as (typeof SEGREDOS)[number])) throw new ErroPedido(400, 'Unknown secret.')
    const b = await corpo(c, z.object({ valor: z.string().trim().min(1).max(2000) }))
    db.guardaSegredo(ws.id, n, await cifra.cifra(b.valor))
    await carregaChaves(ws.id)
    db.registra({
      workspaceId: ws.id,
      tipo: 'segredo.salvo',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: `Salvou ${n}`,
      dados: {},
    })
    return c.json({ ok: true })
  })

  w.delete('/segredos/:nome', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const n = c.req.param('nome')
    if (!SEGREDOS.includes(n as (typeof SEGREDOS)[number])) throw new ErroPedido(400, 'Unknown secret.')
    db.apagaSegredo(ws.id, n)
    await carregaChaves(ws.id)
    db.registra({
      workspaceId: ws.id,
      tipo: 'segredo.apagado',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: `Apagou ${n}`,
      dados: {},
    })
    return c.json({ ok: true })
  })
}
