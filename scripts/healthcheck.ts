const base = `http://127.0.0.1:${process.env.PORT ?? 3000}`
const limit = () => AbortSignal.timeout(4000)

try {
  const h = await fetch(`${base}/api/health`, { signal: limit() })
  const body = (await h.json()) as { publico?: unknown }
  if (!h.ok || typeof body.publico !== 'string' || body.publico === '') {
    console.error(`invalid health (${h.status})`)
    process.exit(1)
  }
  const p = await fetch(`${base}/api/mcp/bridge`, { method: 'POST', signal: limit() })
  if (p.status === 404) {
    console.error('MCP bridge missing (404)')
    process.exit(1)
  }
} catch (e) {
  console.error(`healthcheck failed: ${e instanceof Error ? e.message : String(e)}`)
  process.exit(1)
}
