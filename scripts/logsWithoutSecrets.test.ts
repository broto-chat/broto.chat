import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

/**
 * Log review (#224, ADR 0011): every console.* in the server, the engine, the machine and the database
 * that writes built text (`${...}`, `.message`, raw error) goes through redact/describeError/
 * argsWithoutSecret/urlWithoutSecret. A new call that breaks this fails here.
 */
const ROOT = join(import.meta.dir, '..')
const FOLDERS = ['apps/server/src', 'apps/machine/src', 'packages/engine/src', 'packages/db/src']
const SAFE = /\b(redact|describeError|argsWithoutSecret|urlWithoutSecret|logRaw)\(/
// what is known not to be a secret: data path, port, text from the command line itself
const ALLOWED: RegExp[] = [
  /backup ready at \$\{destination\}/,
  /backup failed: \$\{e instanceof Error/,
  /backup ready, but it could not be recorded: \$\{e instanceof Error/,
  /broto\.chat at http:\/\/localhost:\$\{server\.port\}/,
  // broto-servidor segredo-trocar (ADR 0079): only port, paths, counts and fixed RotationError messages
  /The server is running on port \$\{port\}/,
  /Backup before the swap: \$\{r\.copia\}/,
  /Re-encrypted: \$\{r\.cofre\} vault items/,
  /New secret saved in \$\{r\.guardadoEm\}/,
  /Keep the old secret until you check/,
  /e instanceof RotationError \? e\.message/,
  /New password saved in \$\{file\}/,
  /e instanceof PasswordResetError \? e\.message/,
  /@uso \$\{JSON\.stringify\(\{ agente: agent, acao: action, em: Date\.now\(\) \}\)\}/,
]

function files(dir: string): string[] {
  const outside: string[] = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) outside.push(...files(p))
    else if (p.endsWith('.ts') && !p.endsWith('.test.ts')) outside.push(p)
  }
  return outside
}

describe('logs without secrets (#224)', () => {
  test('console.* with built text goes through redaction', () => {
    const furos: string[] = []
    for (const folder of FOLDERS) {
      for (const file of files(join(ROOT, folder))) {
        const lines = readFileSync(file, 'utf8').split('\n')
        lines.forEach((line, i) => {
          if (!/\bconsole\.(log|error|warn|info|debug)\(/.test(line)) return
          const snippet = lines.slice(i, i + 4).join(' ')
          const built = /\$\{|\.message|, (e|err|erro|error)\b/.test(snippet)
          if (!built || SAFE.test(snippet) || ALLOWED.some((r) => r.test(snippet))) return
          furos.push(`${relative(ROOT, file)}:${i + 1}: ${line.trim()}`)
        })
      }
    }
    expect(furos).toEqual([])
  })

  test('the test sees a hole (sanity)', () => {
    const line = "console.error('failed:', e.message)"
    expect(/\bconsole\.(log|error|warn|info|debug)\(/.test(line)).toBe(true)
    expect(/\$\{|\.message|, (e|err|erro|error)\b/.test(line)).toBe(true)
    expect(SAFE.test(line)).toBe(false)
  })
})
