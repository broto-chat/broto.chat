#!/usr/bin/env bun
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const binario = process.argv[2]
const web = process.argv[3]
if (!binario) {
  console.error('usage: bun scripts/smoke-release.ts <server binary> [UI folder]')
  process.exit(2)
}

const NOME_ESPERADO = 'Seiva'
const porta = 20000 + Math.floor(Math.random() * 20000)
const base = `http://127.0.0.1:${porta}`
const dados = mkdtempSync(join(tmpdir(), 'broto-smoke-'))
const proc = Bun.spawn([binario], {
  env: {
    PATH: process.env.PATH ?? '',
    PORT: String(porta),
    DATA_DIR: dados,
    ...(web ? { WEB_DIR: web } : {}),
  },
  stdout: 'ignore',
  stderr: 'pipe',
})

const falhas: string[] = []
const confere = (ok: boolean, msg: string) => {
  console.log(`${ok ? 'ok   ' : 'FAIL'} ${msg}`)
  if (!ok) falhas.push(msg)
}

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
  confere(health !== null, 'server started and /api/health answered 200')
  if (health) {
    confere(typeof health.publico === 'string' && health.publico !== '', 'health has the publico field')
    confere(health.app === 'broto.chat', 'health.app is broto.chat')
    confere(health.versao !== 'dev', `health.versao is not "dev" (${String(health.versao)})`)
  }

  const ponte = await fetch(`${base}/api/mcp/bridge`, { method: 'POST' })
  confere(ponte.status !== 404, `/api/mcp/bridge is not 404 (${ponte.status})`)

  const REACOES_DO_BROTO_DA_MAIN = ['acompanha-digitacao', 'espiadinha', 'le-mensagem']
  const pet = await fetch(`${base}/broto-pet.js`)
  const petTexto = pet.ok ? await pet.text() : ''
  for (const m of REACOES_DO_BROTO_DA_MAIN)
    confere(petTexto.includes(m), `served broto-pet.js contains "${m}"`)

  const cad = await fetch(`${base}/api/account/signup`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Smoke', email: 'smoke@example.com', senha: 'smoke-12345678' }),
  })
  confere(cad.status === 201, `signup answered 201 (${cad.status})`)
  if (cad.status === 201) {
    const cookie = (cad.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    const ws = ((await cad.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id
    const w = await fetch(`${base}/api/w/${ws}`, { headers: { cookie } })
    const nome = ((await w.json()) as { agentes: { nome: string }[] }).agentes?.[0]?.nome
    confere(nome === NOME_ESPERADO, `main agent is named ${NOME_ESPERADO} (got: ${nome})`)
  }
} finally {
  proc.kill()
  rmSync(dados, { recursive: true, force: true })
}

if (falhas.length) {
  console.error(`\nsmoke test failed: ${falhas.length} item(s)`)
  process.exit(1)
}
console.log('\nsmoke test ok')
