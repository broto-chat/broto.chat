import { afterAll, describe, expect, test } from 'bun:test'
import { chmodSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { argumentosDoCodex, codex, leEventos } from './codex'

const dir = pastaTemporaria('broto-codex-')
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function falso(o: { sai?: number; eventos?: string[]; resposta?: string } = {}) {
  const grava = join(dir, 'grava')
  const bin = join(dir, 'codex')
  const eventos = (
    o.eventos ?? [
      '{"type":"thread.started","thread_id":"t1"}',
      '{"type":"item.completed","item":{"id":"i1","type":"agent_message","text":"oi"}}',
      '{"type":"turn.completed","usage":{"input_tokens":1000,"cached_input_tokens":800,"output_tokens":40}}',
    ]
  )
    .map((l) => `echo '${l.replaceAll("'", "'\\''")}'`)
    .join('\n')
  writeFileSync(
    bin,
    [
      '#!/bin/sh',
      `printf '%s\\n' "$@" > "${grava}.args"`,
      `printf '%s|%s|%s|%s' "$CODEX_HOME" "$CODEX_API_KEY" "$BROTO_PONTE_TOKEN" "$OPENAI_API_KEY" > "${grava}.env"`,
      `cat > "${grava}.stdin"`,
      'ultima=""',
      'anterior=""',
      'for a in "$@"; do if [ "$anterior" = "-o" ]; then ultima="$a"; fi; anterior="$a"; done',
      `printf '%s' '${o.resposta ?? ' resposta do codex '}' > "$ultima"`,
      eventos,
      `exit ${o.sai ?? 0}`,
      '',
    ].join('\n'),
  )
  chmodSync(bin, 0o755)
  return {
    bin,
    args: () => readFileSync(`${grava}.args`, 'utf8').split('\n'),
    env: () => readFileSync(`${grava}.env`, 'utf8').split('|'),
    stdin: () => readFileSync(`${grava}.stdin`, 'utf8'),
  }
}

const base = {
  sistema: 'sistema',
  turnos: [{ papel: 'usuario' as const, texto: 'olá' }],
  ferramentas: [],
  modelo: 'default',
  esforco: 'medium' as const,
  pasta: dir,
}

describe('provedor Codex', () => {
  test('the request goes through the input, the answer comes from the file and usage counts the cache at 10%', async () => {
    const f = falso()
    const r = await codex(f.bin).responde(base)
    expect(r.texto).toBe('resposta do codex')
    expect(f.stdin()).toBe('sistema\n\nolá')
    expect(r.uso).toEqual({ entrada: 280, saida: 40 })
    const a = f.args()
    expect(a.slice(0, 2)).toEqual(['exec', '--json'])
    expect(a).toContain('--ignore-user-config')
    expect(a).toContain('--ephemeral')
    expect(a.at(-2)).toBe('-')
  })

  test('with a bridge: broto enters as an MCP server and the token goes through the environment, never the command line', async () => {
    const f = falso()
    await codex(f.bin).responde({
      ...base,
      ponte: { url: 'http://127.0.0.1:3000/api/mcp/bridge', token: 'segredo-da-ponte', semNativas: ['Bash'] },
    })
    const a = f.args()
    expect(a).toContain('mcp_servers.broto.url="http://127.0.0.1:3000/api/mcp/bridge"')
    expect(a).toContain('mcp_servers.broto.bearer_token_env_var="BROTO_PONTE_TOKEN"')
    expect(a.join(' ')).not.toContain('segredo-da-ponte')
    expect(f.env()[2]).toBe('segredo-da-ponte')
    expect(a).toContain('workspace-write')
  })

  test("an agent with a machine: codex only reads here, and the rest goes through broto's tools", () => {
    const a = argumentosDoCodex(
      'codex',
      { ...base, ponte: { url: 'u', token: 't', semNativas: ['Bash', 'Write'] } },
      'x',
    )
    expect(a).toContain('read-only')
    expect(a).not.toContain('workspace-write')
  })

  test('chosen model and effort reach codex', () => {
    const a = argumentosDoCodex('codex', { ...base, modelo: 'gpt-5-codex', esforco: 'high' }, 'x')
    expect(a).toContain('gpt-5-codex')
    expect(a).toContain('model_reasoning_effort="high"')
  })

  test('an account with a folder uses its login and drops the outside login; an account with a key uses the key', async () => {
    const f = falso()
    process.env.OPENAI_API_KEY = 'chave-da-maquina'
    try {
      await codex(f.bin, { pasta: '/dados/contas-ia/c1' }).responde(base)
      expect(f.env()).toEqual(['/dados/contas-ia/c1', '', '', ''])
      await codex(f.bin, { pasta: '/dados/contas-ia/c2', chave: 'sk-conta' }).responde(base)
      expect(f.env()).toEqual(['/dados/contas-ia/c2', 'sk-conta', '', ''])
    } finally {
      delete process.env.OPENAI_API_KEY
    }
  })

  test('without a login, the error becomes a disconnected account', async () => {
    const f = falso({
      sai: 1,
      eventos: ['{"type":"error","message":"Not logged in. Run `codex login` or set CODEX_API_KEY."}'],
    })
    await expect(codex(f.bin).responde(base)).rejects.toMatchObject({ codigo: 'conta_desconectada' })
  })

  test('plan limit becomes limit exhausted', async () => {
    const f = falso({
      sai: 1,
      eventos: [`{"type":"turn.failed","error":{"message":"You've hit your usage limit. Try again later."}}`],
    })
    await expect(codex(f.bin).responde(base)).rejects.toMatchObject({ codigo: 'limite_esgotado' })
  })
})

test('broken events or of another type do not disturb the reading', () => {
  expect(
    leEventos(
      'lixo\n{"type":"turn.started"}\n{quebrado\n{"type":"turn.completed","usage":{"input_tokens":10,"output_tokens":2}}',
    ),
  ).toEqual({ uso: { entrada: 10, saida: 2 }, erro: null })
})
