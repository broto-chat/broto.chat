#!/usr/bin/env bun
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const binary = process.argv[2]
const web = process.argv[3]
if (!binary) {
  console.error('usage: bun scripts/smoke-release.ts <server binary> [UI folder]')
  process.exit(2)
}

const EXPECTED_NAME = 'Seiva'
const port = 20000 + Math.floor(Math.random() * 20000)
const base = `http://127.0.0.1:${port}`
const data = mkdtempSync(join(tmpdir(), 'broto-smoke-'))
const proc = Bun.spawn([binary], {
  env: {
    PATH: process.env.PATH ?? '',
    PORT: String(port),
    DATA_DIR: data,
    ...(web ? { WEB_DIR: web } : {}),
  },
  stdout: 'ignore',
  stderr: 'pipe',
})

const failures: string[] = []
const check = (ok: boolean, msg: string) => {
  console.log(`${ok ? 'ok   ' : 'FAIL'} ${msg}`)
  if (!ok) failures.push(msg)
}

const reader = Bun.spawnSync([binary, 'ler-documento', 'a.zip'], {
  stdin: Buffer.from('x'),
  env: {},
  timeout: 30_000,
})
check(reader.stdout.toString().startsWith('Cannot read a.zip'), 'the binary runs the document reader')

try {
  let health: Record<string, unknown> | null = null
  for (let i = 0; i < 60 && !health; i++) {
    try {
      const r = await fetch(`${base}/api/health`)
      if (r.ok) health = (await r.json()) as Record<string, unknown>
    } catch {
      await Bun.sleep(500)
    }
  }
  check(health !== null, 'server started and /api/health answered 200')
  if (health) {
    check(typeof health.publico === 'string' && health.publico !== '', 'health has the publico field')
    check(health.app === 'broto.chat', 'health.app is broto.chat')
    check(health.versao !== 'dev', `health.versao is not "dev" (${String(health.versao)})`)
  }

  const bridge = await fetch(`${base}/api/mcp/bridge`, { method: 'POST' })
  check(bridge.status !== 404, `/api/mcp/bridge is not 404 (${bridge.status})`)

  const MAIN_BROTO_REACTIONS = ['acompanha-digitacao', 'espiadinha', 'le-mensagem']
  const pet = await fetch(`${base}/broto-pet.js`)
  const petText = pet.ok ? await pet.text() : ''
  for (const m of MAIN_BROTO_REACTIONS) check(petText.includes(m), `served broto-pet.js contains "${m}"`)

  const cad = await fetch(`${base}/api/account/signup`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Smoke', email: 'smoke@example.com', senha: 'smoke-12345678' }),
  })
  check(cad.status === 201, `signup answered 201 (${cad.status})`)
  if (cad.status === 201) {
    const cookie = (cad.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    const ws = ((await cad.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id
    const w = await fetch(`${base}/api/w/${ws}`, { headers: { cookie } })
    const name = ((await w.json()) as { agentes: { nome: string }[] }).agentes?.[0]?.nome
    check(name === EXPECTED_NAME, `main agent is named ${EXPECTED_NAME} (got: ${name})`)
  }
} finally {
  proc.kill()
  rmSync(data, { recursive: true, force: true })
}

if (failures.length) {
  console.error(`\nsmoke test failed: ${failures.length} item(s)`)
  process.exit(1)
}
console.log('\nsmoke test ok')
