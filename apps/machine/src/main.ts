#!/usr/bin/env bun
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { describeError, REFUSED_TOKEN_EXIT, redact, screenLanguage } from '@broto/types'
import { moveSecretsToStdin, readStdinSecrets } from '@broto/types/stdinSecrets'
import { connectMachine } from './connect'
import { writeError } from './errorLog'
import { JOB_FLAG } from './guard'
import { serveJob } from './guardedJob'
import { setLanguage, t } from './i18n'
import { restoreIfStuck } from './update'

if (process.argv.includes(JOB_FLAG)) {
  await serveJob()
  process.exit(0)
}
const received = readStdinSecrets(process.env)
const env = { ...process.env, ...received }
const { values } = parseArgs({
  options: {
    servidor: { type: 'string' },
    token: { type: 'string' },
    raiz: { type: 'string' },
    computador: { type: 'boolean' },
    idioma: { type: 'string' },
  },
})
setLanguage(screenLanguage(values.idioma ?? Intl.DateTimeFormat().resolvedOptions().locale))
const server = values.servidor ?? env.BROTO_SERVIDOR
const token = values.token ?? env.BROTO_TOKEN
if (!server || !token) {
  console.error(t('usage'))
  process.exit(1)
}
const root = values.raiz ?? env.BROTO_RAIZ ?? join(homedir(), '.broto-maquina')
const runUnderSystemd = Boolean(env.INVOCATION_ID)
process.on('uncaughtException', (e) => {
  writeError(root, 'exception', e)
  console.error(`[broto-maquina] unhandled error, exiting: ${describeError(e)}`)
  process.exit(1)
})
process.on('unhandledRejection', (e) => {
  writeError(root, 'rejection', e)
  console.error(`[broto-maquina] unhandled rejection: ${describeError(e)}`)
})
const programFile = process.argv[1]
const serverDownloadedProgram = programFile?.endsWith('maquina.js') === true
const reinicia = () => {
  if (runUnderSystemd) process.exit(0)
  const next = moveSecretsToStdin(env)
  const child = spawn(process.argv[0] ?? 'bun', process.argv.slice(1), {
    detached: true,
    stdio: ['pipe', 'inherit', 'inherit'],
    env: next.env,
  })
  child.unref()
  child.stdin?.end(next.input, () => process.exit(0))
}
if (
  serverDownloadedProgram &&
  restoreIfStuck(programFile, (s) => console.log(`[broto-maquina] ${redact(s)}`))
)
  reinicia()
const m = connectMachine({
  servidor: server,
  token,
  raiz: root,
  env,
  idioma: values.idioma,
  computador: Boolean(values.computador),
  usa: (agent, action) =>
    console.log(`@uso ${JSON.stringify({ agente: agent, acao: action, em: Date.now() })}`),
  recusado: values.computador ? () => process.exit(REFUSED_TOKEN_EXIT) : undefined,
  atualiza: serverDownloadedProgram
    ? {
        arquivo: programFile,
        reinicia: () => {
          m.para()
          reinicia()
        },
      }
    : undefined,
  log: (s) => console.log(`[broto-maquina] ${redact(s)}`),
})
const exit = () => {
  m.para()
  process.exit(0)
}
process.on('SIGINT', exit)
process.on('SIGTERM', exit)
