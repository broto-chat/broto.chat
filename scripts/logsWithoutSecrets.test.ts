import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

/**
 * Log review (#224, ADR 0011): every console.* in the server, the engine, the machine and the database
 * that writes built text (`${...}`, `.message`, raw error) goes through redact/describeError/
 * argsWithoutSecret/urlWithoutSecret. A new call that breaks this fails here.
 */
const RAIZ = join(import.meta.dir, '..')
const PASTAS = ['apps/server/src', 'apps/machine/src', 'packages/engine/src', 'packages/db/src']
const SEGURO = /\b(redact|describeError|argsWithoutSecret|urlWithoutSecret|logRaw)\(/
// what is known not to be a secret: data path, port, text from the command line itself
const PERMITIDOS: RegExp[] = [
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
  /@uso \$\{JSON\.stringify\(\{ agente: agent, acao: action, em: Date\.now\(\) \}\)\}/,
]

function arquivos(dir: string): string[] {
  const fora: string[] = []
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome)
    if (statSync(p).isDirectory()) fora.push(...arquivos(p))
    else if (p.endsWith('.ts') && !p.endsWith('.test.ts')) fora.push(p)
  }
  return fora
}

describe('logs without secrets (#224)', () => {
  test('console.* with built text goes through redaction', () => {
    const furos: string[] = []
    for (const pasta of PASTAS) {
      for (const arq of arquivos(join(RAIZ, pasta))) {
        const linhas = readFileSync(arq, 'utf8').split('\n')
        linhas.forEach((linha, i) => {
          if (!/\bconsole\.(log|error|warn|info|debug)\(/.test(linha)) return
          const trecho = linhas.slice(i, i + 4).join(' ')
          const montado = /\$\{|\.message|, (e|err|erro|error)\b/.test(trecho)
          if (!montado || SEGURO.test(trecho) || PERMITIDOS.some((r) => r.test(trecho))) return
          furos.push(`${relative(RAIZ, arq)}:${i + 1}: ${linha.trim()}`)
        })
      }
    }
    expect(furos).toEqual([])
  })

  test('the test sees a hole (sanity)', () => {
    const linha = "console.error('failed:', e.message)"
    expect(/\bconsole\.(log|error|warn|info|debug)\(/.test(linha)).toBe(true)
    expect(/\$\{|\.message|, (e|err|erro|error)\b/.test(linha)).toBe(true)
    expect(SEGURO.test(linha)).toBe(false)
  })
})
