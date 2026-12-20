import { chmodSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { pastaDoAgente, rodaNaPastaDoAgente, Zeladoria } from '@broto/motor'
import { descreveErro } from '@broto/tipos'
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
    console.error(`cópia falhou: ${e instanceof Error ? e.message : String(e)}`)
    process.exit(1)
  }
  try {
    Banco.defineEstadoNoArquivo(join(c.DATA_DIR, 'broto.db'), 'copia', { em: Date.now(), destino })
  } catch (e) {
    console.error(`cópia pronta, mas não deu para registrar: ${e instanceof Error ? e.message : String(e)}`)
  }
  console.log(`cópia pronta em ${destino}`)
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
    console.error(`O servidor está ligado na porta ${porta}. Pare-o antes de trocar o segredo.`)
    process.exit(1)
  }
  if (c.BROTO_SECRET && !ambiente) {
    console.error(
      'O segredo atual vem do ambiente (BROTO_SECRET). Diga qual arquivo reescrever: segredo-trocar --ambiente /etc/broto-chat.env',
    )
    process.exit(2)
  }
  const arq = join(c.DATA_DIR, 'segredo')
  const antigo = c.BROTO_SECRET ?? (existsSync(arq) ? readFileSync(arq, 'utf8').trim() : undefined)
  if (!antigo) {
    console.error('Não achei o segredo atual (BROTO_SECRET ou DATA_DIR/segredo). Nada a trocar.')
    process.exit(1)
  }
  try {
    const r = await trocaSegredo({
      dataDir: c.DATA_DIR,
      segredoAntigo: antigo,
      segredoNovo: c.BROTO_SECRET_NOVO ?? geraSegredo(),
      ...(ambiente ? { ambiente } : {}),
    })
    console.log(`Cópia antes da troca: ${r.copia}`)
    console.log(
      `Recifrados: ${r.cofre} itens do cofre, ${r.segredos} segredos, ${r.doisFatores} contas com 2FA. Tudo abriu com o segredo novo.`,
    )
    console.log(
      `Segredo novo guardado em ${r.guardadoEm}. Se ele estava no ambiente do serviço, atualize lá e religue o servidor.`,
    )
    console.log('Guarde o segredo antigo até conferir o servidor: a cópia só abre com ele.')
    console.log(
      'Depois de conferir, apague a cópia pre-troca e as cópias noturnas antigas (ainda abrem com o segredo antigo) e descarte o segredo antigo.',
    )
  } catch (e) {
    console.error(e instanceof ErroTroca ? e.message : 'A troca falhou e nada foi trocado.')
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
  console.error('erro não tratado, encerrando:', descreveErro(e))
  process.exit(1)
})
process.on('unhandledRejection', (e) => {
  erros.registra('servidor', e, 'promessa')
  console.error('promessa rejeitada sem tratamento:', descreveErro(e))
})
motor.inicia(c.AGENDADOR_MS)
const zeladoria = new Zeladoria({
  db,
  recebe: (d) => motor.recebe(d),
  direta: (workspaceId, pessoaId, agente) => motor.direta(workspaceId, pessoaId, agente),
  roda: rodaNaPastaDoAgente({ db, dataDir: c.DATA_DIR, maquinas }),
  posta: (conversaId, agente, texto) => {
    const mensagem = db.criaMensagem({ conversaId, autorTipo: 'agente', autorId: agente.id, texto })
    avisa(agente.workspaceId, { tipo: 'mensagem', conversaId, mensagem })
  },
  julga: async (agente, sistema, texto) => {
    const r = await motor.provedor(agente).responde({
      sistema,
      turnos: [{ papel: 'usuario', texto }],
      ferramentas: [],
      modelo: agente.modelo,
      esforco: 'baixo',
      pasta: pastaDoAgente(c.DATA_DIR, agente.id),
    })
    return r.texto
  },
})
const relogioDaZeladoria = setInterval(
  () => zeladoria.volta().catch((e) => console.error('zeladoria:', descreveErro(e))),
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
  console.error('contas de IA com endereço antigo:', descreveErro(e))
}
religaMaquinas().catch((e) => console.error('máquinas deste servidor:', descreveErro(e)))
telegram.religa().catch((e) => console.error('bots do Telegram:', descreveErro(e)))
console.log(`broto.chat em http://localhost:${servidor.port} · dados em ${c.DATA_DIR}`)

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
    'Aviso: o endereço é https mas TRUST_PROXY está desligado. Atrás de funnel ou proxy, ligue TRUST_PROXY=true; senão o limite de tentativas conta todo mundo como um só IP.',
  )
