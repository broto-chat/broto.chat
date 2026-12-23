const base = `http://127.0.0.1:${process.env.PORT ?? 3000}`
const limite = () => AbortSignal.timeout(4000)

try {
  const h = await fetch(`${base}/api/health`, { signal: limite() })
  const corpo = (await h.json()) as { publico?: unknown }
  if (!h.ok || typeof corpo.publico !== 'string' || corpo.publico === '') {
    console.error(`invalid health (${h.status})`)
    process.exit(1)
  }
  const p = await fetch(`${base}/api/mcp/bridge`, { method: 'POST', signal: limite() })
  if (p.status === 404) {
    console.error('MCP bridge missing (404)')
    process.exit(1)
  }
} catch (e) {
  console.error(`healthcheck failed: ${e instanceof Error ? e.message : String(e)}`)
  process.exit(1)
}
