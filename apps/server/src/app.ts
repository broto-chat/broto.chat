import { createHash, timingSafeEqual } from 'node:crypto'
import { join } from 'node:path'
import { type Config, VERSION } from '@broto/config'
import type { Db } from '@broto/db'
import type { Apps, GanchosGestao, Motor } from '@broto/engine'
import { describeError, type Id, type Notice, type Workspace } from '@broto/types'
import { type Context, Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { serveStatic } from 'hono/bun'
import { secureHeaders } from 'hono/secure-headers'
import { requestPerson } from './auth'
import type { Cipher } from './cipher'
import { createClocks, endEverything } from './clocks'
import { type CloudProvider, createClouds } from './cloud'
import { createAiAccounts, createKeys, environmentOf } from './composition/aiAccounts'
import { createDiskLock } from './composition/diskLock'
import { createApps, createBindings, createEngine, fillManagementHooks } from './composition/engine'
import { createGithub } from './composition/github'
import { createAgentDecider, createMachines, createTeamMachine } from './composition/machines'
import { createNoticesOutsideApp } from './composition/notices'
import { createTelegram } from './composition/telegram'
import { createUsage } from './composition/usage'
import { createVoice } from './composition/voice'
import { lockText, passLocked } from './diskLock'
import { createSender, type Sender } from './email'
import { Central } from './events'
import type { GithubApp } from './githubApp'
import type { GoogleCalendar } from './googleCalendar'
import { type readDisk, registerVersion } from './health'
import { registerRouteAliases } from './http/aliases'
import { errorText, requestLanguage, tr } from './http/language'
import { createPermissions } from './http/permissions'
import { registerRoutes } from './http/registration'
import { RequestError, type Vars } from './http/request'
import { Limitador, limitByIp, requestIp, TotpBlock } from './limit'
import { LinkPreviews } from './linkPreview'
import type { LocalVoice } from './localVoice'
import { LoginsClaude } from './loginClaude'
import { createLog, ErrorLog, type Log, Metricas, observe, safePath } from './observability'
import { PasswordRequests } from './recoverPassword'
import { random } from './sso'
import { Updater } from './update'

export interface Dependencias {
  config: Config
  db: Db
  cifra: Cipher
  motor?: Motor
  apps?: Apps
  nuvens?: CloudProvider[]
  fetch?: typeof fetch
  disco?: typeof readDisk
  log?: Log
  erros?: ErrorLog
  buscaLocal?: typeof fetch
  buscaGithub?: typeof fetch
  loginsClaude?: LoginsClaude
  txt?: (name: string) => Promise<string[][]>
  enviador?: Sender
  buscaAtualizacao?: typeof fetch
  buscaVoz?: typeof fetch
  vozLocal?: LocalVoice
  agendaGoogle?: GoogleCalendar
  fetchTelegram?: typeof fetch
  previas?: LinkPreviews
  existeArquivo?: (path: string) => boolean
  horaAgora?: () => number
  buscaPush?: (url: string, init: RequestInit) => Promise<Response>
}

const hashOf = (x: string) => createHash('sha256').update(x).digest()

const BYTES_BODY_LIMIT = 10 * 1024 * 1024

export function createApp(d: Dependencias) {
  const { config: cfg, db, cifra } = d
  const central = new Central()
  const clocks = createClocks()
  registerVersion(db, VERSION)
  const log = d.log ?? createLog(cfg.LOG_NIVEL, cfg.LOG_FORMATO)
  const metricas = new Metricas()
  const errors = d.erros ?? new ErrorLog()
  const { chaves, carregaChaves } = createKeys(db, cifra)
  const loginsClaude =
    d.loginsClaude ??
    new LoginsClaude({ dataDir: cfg.DATA_DIR, bin: cfg.CLAUDE_BIN, novoId: () => random(12) })
  const accounts = createAiAccounts({ db, cfg, chaves, loginsClaude, log, avisa: (ws, a) => notify(ws, a) })
  const environment = environmentOf(cfg)
  let tokenGithub: ((ws: Id) => Promise<string>) | null = null
  const apps =
    d.apps ??
    createApps({
      db,
      cfg,
      cifra,
      central,
      tokenGithubApp: (ws) => {
        if (!tokenGithub) throw new Error('the GitHub app is not connected on this server')
        return tokenGithub(ws)
      },
    })
  const requestPermissions = createPermissions({ db, avisa: (ws, a) => notify(ws, a) })
  const agentDecider = createAgentDecider(db, requestPermissions.contextoDe)
  const machines = createMachines({
    db,
    cfg,
    central,
    log,
    motor: () => engine,
    quemDecideAgente: agentDecider,
  })
  const managementHooks: GanchosGestao = {}
  let notifyFromEngine = (ws: Id, a: Notice) => central.notify(ws, a)
  const engine =
    d.motor ??
    createEngine({
      db,
      cfg,
      cifra,
      apps,
      maquinas: machines,
      chaves,
      ambiente: environment,
      contas: accounts,
      ganchos: managementHooks,
      avisa: (ws, a) => notifyFromEngine(ws, a),
      registraErro: (wsId, e, where) => {
        errors.register('servidor', e, where, wsId)
      },
      maquinaDoTime: (ws) => maquinaDoTime(ws),
      log,
    })
  const sender = d.enviador ?? createSender(cfg.SMTP_URL, cfg.SMTP_DE)
  fillManagementHooks({
    ganchos: managementHooks,
    db,
    cfg,
    enviador: sender,
    log,
    apps,
    maquinas: machines,
    avisa: (ws, a) => notify(ws, a),
  })
  const { porEmail, empurra: pushPush } = createNoticesOutsideApp({
    db,
    cfg,
    cifra,
    enviador: sender,
    log,
    permissoes: requestPermissions,
    ...(d.buscaPush ? { buscaPush: d.buscaPush } : {}),
  })
  const telegram = createTelegram({
    db,
    cfg,
    cifra,
    ...(d.fetchTelegram ? { fetchTelegram: d.fetchTelegram } : {}),
    app: () => app,
  })
  const notify = (ws: Id, a: Notice) => {
    central.notify(ws, a)
    porEmail(ws, a)
    telegram.notice(ws, a)
  }
  notifyFromEngine = notify

  const app = new Hono<{ Variables: Vars }>()
  registerRouteAliases(app)
  app.use('*', observe(log, metricas))
  app.use('/api/*', async (c, next) => {
    const who = requestPerson(c, db)
    if (who) c.set('pessoa', who)
    await next()
  })

  const windowMs = cfg.LIMITE_JANELA_S * 1000
  const byIp = new Limitador(cfg.LIMITE_TENTATIVAS, windowMs)
  const byAccount = new Limitador(cfg.LIMITE_TENTATIVAS, windowMs)
  const byTokenIp = new Limitador(cfg.LIMITE_TENTATIVAS * 3, windowMs)
  const byRegistration = new Limitador(cfg.LIMITE_TENTATIVAS, windowMs)
  const pairingViewLimiter = new Limitador(cfg.LIMITE_TENTATIVAS * 3, windowMs)
  const totp = new TotpBlock(5)
  const ipOf = (c: Context) => requestIp(c, cfg.TRUST_PROXY)
  for (const path of ['/scim/*', '/api/trigger/*', '/api/hook/*', '/api/mcp/*', '/api/invite/*', '/api/v1/*'])
    app.use(path, limitByIp(byTokenIp, ipOf))
  app.use('/api/account/signup', async (c, next) =>
    c.req.method === 'POST' ? limitByIp(byRegistration, ipOf, true)(c, next) : next(),
  )
  app.use(
    '*',
    secureHeaders({
      xContentTypeOptions: true,
      xFrameOptions: 'DENY',
      contentSecurityPolicy: { frameAncestors: ["'none'"] },
      referrerPolicy: 'same-origin',
      strictTransportSecurity: cfg.PUBLIC_URL.startsWith('https:')
        ? 'max-age=15552000; includeSubDomains'
        : false,
      crossOriginResourcePolicy: false,
      crossOriginOpenerPolicy: false,
    }),
  )
  app.use(
    '/api/*',
    bodyLimit({
      maxSize: BYTES_BODY_LIMIT,
      onError: (c) => c.json({ erro: tr(c, 'The request is too large.') }, 413),
    }),
  )

  const diskLock = createDiskLock({
    db,
    cfg,
    central,
    log,
    motor: engine,
    maquinas: machines,
    relogios: clocks,
    disco: d.disco,
  })
  app.use('/api/*', async (c, next) => {
    if (!diskLock.travado || passLocked(c.req.method, c.req.path)) return next()
    return c.json(
      {
        erro: lockText(diskLock.estado.livre ?? 0, requestLanguage(c)),
        codigo: 'disco_cheio',
        disco: diskLock.estado,
      },
      507,
    )
  })

  app.onError((error, c) => {
    if (error instanceof RequestError) return c.json({ erro: errorText(c, error) }, error.status)
    log.error('unhandled error', {
      erro: describeError(error),
      metodo: c.req.method,
      caminho: safePath(c.req.path),
    })
    const route = c.req.routePath && c.req.routePath !== '/*' ? c.req.routePath : 'outra'
    const errorWs = (c.get('workspace') as Workspace | undefined)?.id
    if (errorWs) errors.register('servidor', error, `${c.req.method} ${safePath(route)}`, errorWs)
    return c.json({ erro: tr(c, 'Something went wrong on our side.') }, 500)
  })

  const fromApp = (c: Context) => {
    const t = c.req.header('x-broto-app') ?? ''
    const certo = cfg.APP_TOKEN ?? ''
    if (!certo || !timingSafeEqual(hashOf(t), hashOf(certo))) throw new RequestError(404, 'Not found.')
  }

  const DIR_MACHINE = join(import.meta.dir, '..', '..', 'machine')

  const safe = cfg.PUBLIC_URL.startsWith('https')

  const passwordRequests = new PasswordRequests()

  const eu = (c: Parameters<typeof requestPerson>[0]) => {
    const p = requestPerson(c, db)
    if (!p) throw new RequestError(401, 'Sign in to your account.')
    return p
  }

  const updater = new Updater({
    db,
    dataDir: cfg.DATA_DIR,
    versao: VERSION,
    canal: cfg.CANAL,
    modo: cfg.BROTO_INSTALACAO ?? 'nenhum',
    busca: d.buscaAtualizacao ?? fetch,
    ...(d.existeArquivo ? { existe: d.existeArquivo } : {}),
    ...(d.horaAgora ? { hora: d.horaAgora } : {}),
    log: (t) => log.info(t),
  })
  if (cfg.BROTO_INSTALACAO) {
    updater.clearOldRequest()
    const tick = () => void updater.tick().catch((e) => log.warn('update', { erro: (e as Error).message }))
    clocks.depois(tick, 2 * 60_000)
    clocks.aCada(tick, 15 * 60_000)
  }

  const w = new Hono<{ Variables: Vars }>()

  w.use('*', async (c, next) => {
    const p = requestPerson(c, db)
    if (!p) throw new RequestError(401, 'Sign in to your account.')
    const wsId = c.req.param('ws') ?? ''
    const role = db.role(wsId, p.id)
    const ws = db.workspace(wsId)
    if (!role || !ws) throw new RequestError(404, 'Workspace not found.')
    c.set('pessoa', p)
    c.set('workspace', ws)
    c.set('cargo', role)
    if (!chaves.has(`${ws.id}:carregado`)) {
      await carregaChaves(ws.id)
      chaves.set(`${ws.id}:carregado`, '1')
    }
    await next()
  })

  const { precoDe, donoDe, usoDaPessoa, validaOrganizacao } = createUsage(db)
  const previews =
    d.previas ??
    new LinkPreviews({
      proibidos: ['localhost', '127.0.0.1', '::1', '0.0.0.0'].map((h) => `${h}:${cfg.PORT}`),
    })

  const voice = createVoice({
    db,
    cfg,
    log,
    chaves,
    ambiente: environment,
    ...(d.vozLocal ? { vozLocal: d.vozLocal } : {}),
    ...(d.buscaVoz ? { buscaVoz: d.buscaVoz } : {}),
  })

  const clouds = d.nuvens ?? createClouds()

  clocks.aCada(() => db.expireRecordings(), 60_000)
  clocks.aCada(
    () => void apps.retryTemporaryFailures().catch((e) => log.error('app', { erro: describeError(e) })),
    5 * 60_000,
  )
  const enable = createBindings({ db, apps, avisa: notify })

  const { entregaGithub, vigiaGithub, avisoRotinaGithub, ligaFerramentasGithub } = createGithub({
    db,
    apps,
    motor: engine,
    relogios: clocks,
    travaDeDisco: diskLock,
    avisa: notify,
    liga: enable,
    busca: d.buscaGithub ?? fetch,
  })

  const githubApp: GithubApp = {
    token: (ws) => merged.githubApp.token(ws),
    estado: (ws) => merged.githubApp.estado(ws),
  }
  tokenGithub = githubApp.token

  const merged = registerRoutes({
    app,
    w,
    cfg,
    db,
    cifra,
    log,
    erros: errors,
    avisa: notify,
    motor: engine,
    eu,
    buscaAuditoria: d.fetch ?? fetch,
    empurraPush: pushPush,
    enviador: sender,
    chaves,
    carregaChaves,
    ambiente: environment,
    voz: voice,
    telegram,
    ganchosGestao: managementHooks,
    precoDe,
    donoDe,
    validaOrganizacao,
    buscaGithub: d.buscaGithub,
    tokenGithub: (ws) => apps.teamTokenGithub(ws),
    maquinas: machines,
    nuvens: clouds,
    apps,
    liga: enable,
    githubApp,
    relogios: clocks,
    loginsClaude,
    buscaLocal: d.buscaLocal,
    txt: d.txt,
    central,
    avisoRotinaGithub,
    disco: d.disco,
    travaDeDisco: diskLock,
    agendaGoogle: d.agendaGoogle,
    seguro: safe,
    ipDe: ipOf,
    previas: previews,
    usoDaPessoa,
    porTokenIp: byTokenIp,
    doApp: fromApp,
    dirMaquina: DIR_MACHINE,
    atualizador: updater,
    porIp: byIp,
    porConta: byAccount,
    porVerPareamento: pairingViewLimiter,
    totp,
    pedidosDeSenha: passwordRequests,
    metricas,
    entregaGithub,
    ligaFerramentasGithub,
    ...requestPermissions,
  })

  app.route('/api/w/:ws', w)

  app.all('/.well-known/*', (c) => c.json({ erro: tr(c, 'Not found.') }, 404))

  app.all('/api/*', (c) => c.json({ erro: tr(c, 'Not found.') }, 404))

  if (cfg.WEB_DIR) {
    app.use('/*', serveStatic({ root: cfg.WEB_DIR }))
    app.get('*', serveStatic({ root: cfg.WEB_DIR, rewriteRequestPath: () => '/index.html' }))
  }

  const { maquinaDoTime, religaMaquinas } = createTeamMachine({
    db,
    cfg,
    cifra,
    log,
    maquinas: machines,
    avisa: notify,
  })

  const checkOldAiAccounts = () => {
    for (const w of db.allWorkspaces()) merged.confereEnderecosContasIa(w.id)
  }

  return {
    app,
    encerra: () => endEverything(clocks, [engine, telegram, machines, apps]),
    motor: engine,
    travaDeDisco: diskLock,
    central,
    apps,
    maquinas: machines,
    religaMaquinas,
    confereContasIaAntigas: checkOldAiAccounts,
    githubApp,
    vigiaGithub,
    enviaAgendadas: merged.enviaAgendadas,
    avisaReunioesComecando: merged.avisaReunioesComecando,
    entregaGithub,
    avisa: notify,
    reverificaDominiosSso: merged.reverificaDominiosSso,
    telegram,
  }
}
