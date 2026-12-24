import { readFileSync } from 'node:fs'

const MARKER = 'BROTO_STDIN_SECRETS'
const NAMES = ['APP_TOKEN', 'BROTO_SECRET', 'BROTO_TOKEN']

type Env = Record<string, string | undefined>

export function moveSecretsToStdin(env: Env): { env: Record<string, string>; input: string } {
  const rest: Record<string, string> = { [MARKER]: '1' }
  const secrets: Record<string, string> = {}
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined) continue
    if (NAMES.includes(name)) secrets[name] = value
    else rest[name] = value
  }
  return { env: rest, input: JSON.stringify(secrets) }
}

export function readStdinSecrets(env: Env, read = () => readFileSync(0, 'utf8')): Record<string, string> {
  if (env[MARKER] !== '1') return {}
  delete env[MARKER]
  const sent = JSON.parse(read()) as Record<string, unknown>
  const secrets: Record<string, string> = {}
  for (const name of NAMES) {
    const value = sent[name]
    if (typeof value === 'string') secrets[name] = value
  }
  return secrets
}
