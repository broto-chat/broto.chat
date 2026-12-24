import { chmodSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { pastaDoAgente, rodaNaPastaDoAgente, Zeladoria } from '@broto/motor'
import { describeError, redact } from '@broto/tipos'
import { criaApp } from './app'
import { criaCifra, segredoMestre } from './cifra'
import { RegistroErros } from './observabilidade'
import { lerDisco } from './saude'
import { ErroTroca, geraSegredo, trocaSegredo } from './trocaSegredo'

const c = config()

if (process.argv[2] === 'copia') {
  const destino = process.argv[3]
  if (!destino) {
    console.error('uso: broto-servidor copia <arquivo.db>')
    process.exit(2)
  }
  try {
    Banco.copiaDe(join(c.DATA_DIR, 'broto.db'), destino)
  } catch (e) {
    console.error(`backup failed: ${redact(e instanceof Error ? e.message : String(e))}`)
    process.exit(1)
  }
  try {
    Banco.defineEstadoNoArquivo(join(c.DATA_DIR, 'broto.db'), 'copia', { em: Date.now(), destino })
  } catch (e) {
    console.error(
      `backup ready, but it could not be recorded: ${redact(e instanceof Error ? e.message : String(e))}`,
    )
  }
  console.log(`backup ready at ${destino}`)
  process.exit(0)
}

if (process.argv[2] === 'segredo-trocar') {
  const i = process.argv.indexOf('--ambiente')
  const ambiente = i > -1 ? process.argv[i + 1] : undefined
  const portaAmb =
    ambiente && existsSync(ambiente)
      ? /^\s*(?:export\s+)?PORT\s*=\s*["']?(\d+)/m.exec(readFileSync(ambiente, 'utf8'))?.[1]
      : undefined
  const porta = portaAmb ?? c.PORT
  const aberto = await fetch(`http://127.0.0.1:${porta}/api/health`, { signal: AbortSignal.timeout(1500) })
    .then(() => true)
    .catch(() => false)
  if (aberto) {
    console.error(`The server is running on port ${porta}. Stop it before swapping the secret.`)
    process.exit(1)
  }
  if (c.BROTO_SECRET && !ambiente) {
    console.error(
      'The current secret comes from the environment (BROTO_SECRET). Say which file to rewrite: segredo-trocar --ambiente /etc/broto-chat.env',
    )
    process.exit(2)
  }
  const arq = join(c.DATA_DIR, 'segredo')
  const antigo = c.BROTO_SECRET ?? (existsSync(arq) ? readFileSync(arq, 'utf8').trim() : undefined)
  if (!antigo) {
    console.error('Could not find the current secret (BROTO_SECRET or DATA_DIR/segredo). Nothing to swap.')
    process.exit(1)
  }
  try {
    const r = await trocaSegredo({
      dataDir: c.DATA_DIR,
      segredoAntigo: antigo,
      segredoNovo: c.BROTO_SECRET_NOVO ?? geraSegredo(),
      ...(ambiente ? { ambiente } : {}),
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
    console.error(e instanceof ErroTroca ? e.message : 'The swap failed and nothing was changed.')
    process.exit(1)
  }
  process.exit(0)
}

mkdirSync(c.DATA_DIR, { recursive: true, mode: 0o700 })
chmodSync(c.DATA_DIR, 0o700)
const db = new Banco(join(c.DATA_DIR, 'broto.db'))
const cifra = await criaCifra(segredoMestre(c.DATA_DIR, c.BROTO_SECRET))
const erros = new RegistroErros()
const {
  app,
  encerra: encerraApp,
  motor,
  maquinas,
  religaMaquinas,
  confereContasIaAntigas,
  telegram,
  avisa,
} = criaApp({
  config: c,
  db,
  cifra,
  erros,
  disco: lerDisco,
})
process.on('uncaughtException', (e) => {
  console.error('unhandled error, shutting down:', describeError(e))
  process.exit(1)
})
process.on('unhandledRejection', (e) => {
  erros.registra('servidor', e, 'promessa')
  console.error('unhandled promise rejection:', describeError(e))
})
motor.inicia(c.AGENDADOR_MS)
const zeladoria = new Zeladoria({
  db,
  recebe: (d) => motor.recebe(d),
  direta: (workspaceId, pessoaId, agente) => motor.direta(workspaceId, pessoaId, agente),
  roda: rodaNaPastaDoAgente({ db, dataDir: c.DATA_DIR, maquinas }),
  posta: (conversaId, agente, texto) => {
    const mensagem = db.criaMensagem({ conversaId, autorTipo: 'agent', autorId: agente.id, texto })
    avisa(agente.workspaceId, { tipo: 'mensagem', conversaId, mensagem })
  },
  julga: async (agente, sistema, texto) => {
    const r = await motor.provedor(agente).responde({
      sistema,
      leve: true,
      turnos: [{ papel: 'usuario', texto }],
      ferramentas: [],
      modelo: agente.modelo,
      esforco: 'low',
      pasta: pastaDoAgente(c.DATA_DIR, agente.id),
    })
    return r.texto
  },
})
const relogioDaZeladoria = setInterval(
  () => zeladoria.volta().catch((e) => console.error('zeladoria:', describeError(e))),
  c.AGENDADOR_MS,
)

const servidor = Bun.serve({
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
telegram.religa().catch((e) => console.error('Telegram bots:', describeError(e)))
console.log(`broto.chat at http://localhost:${servidor.port} · data in ${c.DATA_DIR}`)

const encerra = async () => {
  clearInterval(relogioDaZeladoria)
  await encerraApp()
  db.fecha()
  process.exit(0)
}
process.on('SIGINT', encerra)
process.on('SIGTERM', encerra)
if (!c.TRUST_PROXY && c.PUBLIC_URL.startsWith('https://'))
  console.warn(
    'Warning: the address is https but TRUST_PROXY is off. Behind a funnel or proxy, set TRUST_PROXY=true; otherwise the attempt limit counts everyone as a single IP.',
  )
