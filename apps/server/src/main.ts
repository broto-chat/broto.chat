import { chmodSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { config, loadStdinSecrets } from '@broto/config'
import { Db } from '@broto/db'
import {
  DOCUMENT_COMMAND,
  pastaDoAgente,
  rodaNaPastaDoAgente,
  runDocumentReader,
  wholeReply,
  Zeladoria,
} from '@broto/engine'
import { describeError, redact } from '@broto/types'
import { createApp } from './app'
import { createCipher, masterSecret } from './cipher'
import { readDisk } from './health'
import { ErrorLog } from './observability'
import { PasswordResetError, resetPassword } from './passwordReset'
import { generateSecret, RotationError, rotateSecret } from './rotateSecret'

if (process.argv[2] === DOCUMENT_COMMAND) {
  await runDocumentReader(process.argv[3] ?? '')
  process.exit(0)
}

loadStdinSecrets()
const c = config()

if (process.argv[2] === 'copia') {
  const destination = process.argv[3]
  if (!destination) {
    console.error('uso: broto-servidor copia <arquivo.db>')
    process.exit(2)
  }
  try {
    Db.copyOf(join(c.DATA_DIR, 'broto.db'), destination)
  } catch (e) {
    console.error(`backup failed: ${redact(e instanceof Error ? e.message : String(e))}`)
    process.exit(1)
  }
  try {
    Db.setStateInFile(join(c.DATA_DIR, 'broto.db'), 'copia', { em: Date.now(), destino: destination })
  } catch (e) {
    console.error(
      `backup ready, but it could not be recorded: ${redact(e instanceof Error ? e.message : String(e))}`,
    )
  }
  console.log(`backup ready at ${destination}`)
  process.exit(0)
}

if (process.argv[2] === 'password-reset') {
  const email = process.argv[3]
  if (!email) {
    console.error('usage: broto-servidor password-reset <email>')
    process.exit(2)
  }
  try {
    const file = await resetPassword(new Db(join(c.DATA_DIR, 'broto.db')), c.DATA_DIR, email)
    console.log(`New password saved in ${file}. Hand it to the person and delete the file.`)
  } catch (e) {
    console.error(e instanceof PasswordResetError ? e.message : 'The reset failed.')
    process.exit(1)
  }
  process.exit(0)
}

if (process.argv[2] === 'segredo-trocar') {
  const i = process.argv.indexOf('--ambiente')
  const environment = i > -1 ? process.argv[i + 1] : undefined
  const envPort =
    environment && existsSync(environment)
      ? /^\s*(?:export\s+)?PORT\s*=\s*["']?(\d+)/m.exec(readFileSync(environment, 'utf8'))?.[1]
      : undefined
  const port = envPort ?? c.PORT
  const open = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1500) })
    .then(() => true)
    .catch(() => false)
  if (open) {
    console.error(`The server is running on port ${port}. Stop it before swapping the secret.`)
    process.exit(1)
  }
  if (c.BROTO_SECRET && !environment) {
    console.error(
      'The current secret comes from the environment (BROTO_SECRET). Say which file to rewrite: segredo-trocar --ambiente /etc/broto-chat.env',
    )
    process.exit(2)
  }
  const file = join(c.DATA_DIR, 'segredo')
  const old = c.BROTO_SECRET ?? (existsSync(file) ? readFileSync(file, 'utf8').trim() : undefined)
  if (!old) {
    console.error('Could not find the current secret (BROTO_SECRET or DATA_DIR/segredo). Nothing to swap.')
    process.exit(1)
  }
  try {
    const r = await rotateSecret({
      dataDir: c.DATA_DIR,
      segredoAntigo: old,
      segredoNovo: c.BROTO_SECRET_NOVO ?? generateSecret(),
      ...(environment ? { ambiente: environment } : {}),
    })
    console.log(`Backup before the swap: ${r.copia}`)
    console.log(
      `Re-encrypted: ${r.cofre} vault items, ${r.segredos} secrets, ${r.doisFatores} accounts with 2FA. Everything opened with the new secret.`,
    )
    console.log(
      `New secret saved in ${r.guardadoEm}. If it was in the service environment, update it there and restart the server.`,
    )
    console.log('Keep the old secret until you check the server: the backup only opens with it.')
    console.log(
      'After checking, delete the pre-swap backup and the old nightly backups (they still open with the old secret) and discard the old secret.',
    )
  } catch (e) {
    console.error(e instanceof RotationError ? e.message : 'The swap failed and nothing was changed.')
    process.exit(1)
  }
  process.exit(0)
}

mkdirSync(c.DATA_DIR, { recursive: true, mode: 0o700 })
chmodSync(c.DATA_DIR, 0o700)
const db = new Db(join(c.DATA_DIR, 'broto.db'))
const cipher = await createCipher(masterSecret(c.DATA_DIR, c.BROTO_SECRET))
const errors = new ErrorLog()
const {
  app,
  encerra: endApp,
  motor,
  maquinas,
  religaMaquinas,
  confereContasIaAntigas,
  telegram,
  avisa,
} = createApp({
  config: c,
  db,
  cifra: cipher,
  erros: errors,
  disco: readDisk,
})
process.on('uncaughtException', (e) => {
  console.error('unhandled error, shutting down:', describeError(e))
  process.exit(1)
})
process.on('unhandledRejection', (e) => {
  errors.register('servidor', e, 'promessa')
  console.error('unhandled promise rejection:', describeError(e))
})
motor.start(c.AGENDADOR_MS)
const housekeeping = new Zeladoria({
  db,
  recebe: (d) => motor.receive(d),
  direta: (workspaceId, personId, agent) => motor.direct(workspaceId, personId, agent),
  roda: rodaNaPastaDoAgente({ db, dataDir: c.DATA_DIR, maquinas }),
  posta: (conversationId, agent, text) => {
    const message = db.createMessage({
      conversaId: conversationId,
      autorTipo: 'agent',
      autorId: agent.id,
      texto: text,
    })
    avisa(agent.workspaceId, { tipo: 'mensagem', conversaId: conversationId, mensagem: message })
  },
  julga: async (agent, system, text) => {
    const r = await motor.provider(agent).responde({
      sistema: system,
      leve: true,
      turnos: [{ papel: 'usuario', texto: text }],
      ferramentas: [],
      modelo: agent.modelo,
      esforco: 'low',
      pasta: pastaDoAgente(c.DATA_DIR, agent.id),
    })
    return wholeReply(r).texto
  },
})
const housekeepingClock = setInterval(
  () => housekeeping.rollback().catch((e) => console.error('zeladoria:', describeError(e))),
  c.AGENDADOR_MS,
)

const server = Bun.serve({
  port: c.PORT,
  hostname: c.HOST,
  idleTimeout: 0,
  fetch(req, srv) {
    if (maquinas.upgrade(req, srv)) return undefined
    return app.fetch(req, { ip: srv.requestIP(req)?.address })
  },
  websocket: maquinas.websocket,
})
try {
  confereContasIaAntigas()
} catch (e) {
  console.error('AI accounts with an old address:', describeError(e))
}
religaMaquinas().catch((e) => console.error('machines on this server:', describeError(e)))
telegram.reconnect().catch((e) => console.error('Telegram bots:', describeError(e)))
console.log(`broto.chat at http://localhost:${server.port} · data in ${c.DATA_DIR}`)

const encerra = async () => {
  clearInterval(housekeepingClock)
  await endApp()
  db.close()
  process.exit(0)
}
process.on('SIGINT', encerra)
process.on('SIGTERM', encerra)
if (!c.TRUST_PROXY && c.PUBLIC_URL.startsWith('https://'))
  console.warn(
    'Warning: the address is https but TRUST_PROXY is off. Behind a funnel or proxy, set TRUST_PROXY=true; otherwise the attempt limit counts everyone as a single IP.',
  )
