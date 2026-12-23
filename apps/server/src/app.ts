import { createHash, timingSafeEqual } from 'node:crypto'
import { join } from 'node:path'
import { type Config, VERSAO } from '@broto/config'
import type { Banco } from '@broto/db'
import type { Apps, GanchosGestao, Motor } from '@broto/motor'
import { type Aviso, descreveErro, type Id, type Workspace } from '@broto/tipos'
import { type Context, Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { serveStatic } from 'hono/bun'
import { secureHeaders } from 'hono/secure-headers'
import type { AgendaGoogle } from './agendaGoogle'
import { Atualizador } from './atualizacao'
import { pessoaDoPedido } from './auth'
import type { Cifra } from './cifra'
import { criaEnviador, type Enviador } from './email'
import { Central } from './eventos'
import type { GithubApp } from './githubApp'
import { registraAliasesDeRotas } from './http/aliases'
import { idiomaDoPedido, textoDoErro, tr } from './http/idioma'
import { ErroPedido, type Vars } from './http/pedido'
import { criaPermissoes } from './http/permissoes'
import { registraRotas } from './http/registro'
import { BloqueioTotp, ipDoPedido, Limitador, limitaPorIp } from './limite'
import { LoginsClaude } from './loginClaude'
import { criaAvisosForaDoApp } from './montagem/avisos'
import { ambienteDe, criaChaves, criaContasIa } from './montagem/contasIa'
import { criaGithub } from './montagem/github'
import { criaMaquinaDoTime, criaMaquinas, criaQuemDecideAgente } from './montagem/maquinas'
import { criaApps, criaLiga, criaMotor, preencheGanchosGestao } from './montagem/motor'
import { criaTelegram } from './montagem/telegram'
import { criaTravaDeDisco } from './montagem/travaDeDisco'
import { criaUso } from './montagem/uso'
import { criaVoz } from './montagem/voz'
import { criaNuvens, type ProvedorNuvem } from './nuvem'
import { caminhoSeguro, criaLog, type Log, Metricas, observa, RegistroErros } from './observabilidade'
import { PreviasDeLink } from './previaLink'
import { PedidosDeSenha } from './recuperaSenha'
import { criaRelogios, encerraTudo } from './relogios'
import { type lerDisco, registraVersao } from './saude'
import { aleatorio } from './sso'
import { passaTravado, textoDaTrava } from './travaDeDisco'
import type { VozLocal } from './vozLocal'

export interface Dependencias {
  config: Config
  db: Banco
  cifra: Cifra
  motor?: Motor
  apps?: Apps
  nuvens?: ProvedorNuvem[]
  fetch?: typeof fetch
  disco?: typeof lerDisco
  log?: Log
  erros?: RegistroErros
  buscaLocal?: typeof fetch
  buscaGithub?: typeof fetch
  loginsClaude?: LoginsClaude
  txt?: (nome: string) => Promise<string[][]>
  enviador?: Enviador
  buscaAtualizacao?: typeof fetch
  buscaVoz?: typeof fetch
  vozLocal?: VozLocal
  agendaGoogle?: AgendaGoogle
  fetchTelegram?: typeof fetch
  previas?: PreviasDeLink
  existeArquivo?: (caminho: string) => boolean
  horaAgora?: () => number
  buscaPush?: (url: string, init: RequestInit) => Promise<Response>
}

const hashDe = (x: string) => createHash('sha256').update(x).digest()

const LIMITE_CORPO_BYTES = 10 * 1024 * 1024

export function criaApp(d: Dependencias) {
  const { config: cfg, db, cifra } = d
  const central = new Central()
  const relogios = criaRelogios()
  registraVersao(db, VERSAO)
  const log = d.log ?? criaLog(cfg.LOG_NIVEL, cfg.LOG_FORMATO)
  const metricas = new Metricas()
  const erros = d.erros ?? new RegistroErros()
  const { chaves, carregaChaves } = criaChaves(db, cifra)
  const loginsClaude =
    d.loginsClaude ??
    new LoginsClaude({ dataDir: cfg.DATA_DIR, bin: cfg.CLAUDE_BIN, novoId: () => aleatorio(12) })
  const contas = criaContasIa({ db, cfg, chaves, loginsClaude, log, avisa: (ws, a) => avisa(ws, a) })
  const ambiente = ambienteDe(cfg)
  let tokenGithub: ((ws: Id) => Promise<string>) | null = null
  const apps =
    d.apps ??
    criaApps({
      db,
      cfg,
      cifra,
      central,
      tokenGithubApp: (ws) => {
        if (!tokenGithub) throw new Error('the GitHub app is not connected on this server')
        return tokenGithub(ws)
      },
    })
  const permissoesDoPedido = criaPermissoes({ db, avisa: (ws, a) => avisa(ws, a) })
  const quemDecideAgente = criaQuemDecideAgente(db, permissoesDoPedido.contextoDe)
  const maquinas = criaMaquinas({ db, cfg, central, log, motor: () => motor, quemDecideAgente })
  const ganchosGestao: GanchosGestao = {}
  let avisaDoMotor = (ws: Id, a: Aviso) => central.avisa(ws, a)
  const motor =
    d.motor ??
    criaMotor({
      db,
      cfg,
      cifra,
      apps,
      maquinas,
      chaves,
      ambiente,
      contas,
      ganchos: ganchosGestao,
      avisa: (ws, a) => avisaDoMotor(ws, a),
      registraErro: (wsId, e, onde) => {
        erros.registra('servidor', e, onde, wsId)
      },
      maquinaDoTime: (ws) => maquinaDoTime(ws),
      log,
    })
  const enviador = d.enviador ?? criaEnviador(cfg.SMTP_URL, cfg.SMTP_DE)
  preencheGanchosGestao({
    ganchos: ganchosGestao,
    db,
    cfg,
    enviador,
    log,
    apps,
    maquinas,
    avisa: (ws, a) => avisa(ws, a),
  })
  const { porEmail, empurra: empurraPush } = criaAvisosForaDoApp({
    db,
    cfg,
    cifra,
    enviador,
    log,
    permissoes: permissoesDoPedido,
    ...(d.buscaPush ? { buscaPush: d.buscaPush } : {}),
  })
  const telegram = criaTelegram({
    db,
    cfg,
    cifra,
    ...(d.fetchTelegram ? { fetchTelegram: d.fetchTelegram } : {}),
    app: () => app,
  })
  const avisa = (ws: Id, a: Aviso) => {
    central.avisa(ws, a)
    porEmail(ws, a)
    telegram.aviso(ws, a)
  }
  avisaDoMotor = avisa

  const app = new Hono<{ Variables: Vars }>()
  registraAliasesDeRotas(app)
  app.use('*', observa(log, metricas))
  app.use('/api/*', async (c, next) => {
    const quem = pessoaDoPedido(c, db)
    if (quem) c.set('pessoa', quem)
    await next()
  })

  const janelaMs = cfg.LIMITE_JANELA_S * 1000
  const porIp = new Limitador(cfg.LIMITE_TENTATIVAS, janelaMs)
  const porConta = new Limitador(cfg.LIMITE_TENTATIVAS, janelaMs)
  const porTokenIp = new Limitador(cfg.LIMITE_TENTATIVAS * 3, janelaMs)
  const porCadastro = new Limitador(cfg.LIMITE_TENTATIVAS, janelaMs)
  const porVerPareamento = new Limitador(cfg.LIMITE_TENTATIVAS * 3, janelaMs)
  const totp = new BloqueioTotp(5)
  const ipDe = (c: Context) => ipDoPedido(c, cfg.TRUST_PROXY)
  for (const caminho of [
    '/scim/*',
    '/api/trigger/*',
    '/api/hook/*',
    '/api/mcp/*',
    '/api/invite/*',
    '/api/v1/*',
  ])
    app.use(caminho, limitaPorIp(porTokenIp, ipDe))
  app.use('/api/account/signup', async (c, next) =>
    c.req.method === 'POST' ? limitaPorIp(porCadastro, ipDe, true)(c, next) : next(),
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
      maxSize: LIMITE_CORPO_BYTES,
      onError: (c) => c.json({ erro: tr(c, 'The request is too large.') }, 413),
    }),
  )

  const travaDeDisco = criaTravaDeDisco({ db, cfg, central, log, motor, maquinas, relogios, disco: d.disco })
  app.use('/api/*', async (c, next) => {
    if (!travaDeDisco.travado || passaTravado(c.req.method, c.req.path)) return next()
    return c.json(
      {
        erro: textoDaTrava(travaDeDisco.estado.livre ?? 0, idiomaDoPedido(c)),
        codigo: 'disco_cheio',
        disco: travaDeDisco.estado,
      },
      507,
    )
  })

  app.onError((erro, c) => {
    if (erro instanceof ErroPedido) return c.json({ erro: textoDoErro(c, erro) }, erro.status)
    log.error('unhandled error', {
      erro: descreveErro(erro),
      metodo: c.req.method,
      caminho: caminhoSeguro(c.req.path),
    })
    const rota = c.req.routePath && c.req.routePath !== '/*' ? c.req.routePath : 'outra'
    const wsDoErro = (c.get('workspace') as Workspace | undefined)?.id
    if (wsDoErro) erros.registra('servidor', erro, `${c.req.method} ${caminhoSeguro(rota)}`, wsDoErro)
    return c.json({ erro: tr(c, 'Something went wrong on our side.') }, 500)
  })

  const doApp = (c: Context) => {
    const t = c.req.header('x-broto-app') ?? ''
    const certo = cfg.APP_TOKEN ?? ''
    if (!certo || !timingSafeEqual(hashDe(t), hashDe(certo))) throw new ErroPedido(404, 'Not found.')
  }

  const DIR_MAQUINA = join(import.meta.dir, '..', '..', 'maquina')

  const seguro = cfg.PUBLIC_URL.startsWith('https')

  const pedidosDeSenha = new PedidosDeSenha()

  const eu = (c: Parameters<typeof pessoaDoPedido>[0]) => {
    const p = pessoaDoPedido(c, db)
    if (!p) throw new ErroPedido(401, 'Sign in to your account.')
    return p
  }

  const atualizador = new Atualizador({
    db,
    dataDir: cfg.DATA_DIR,
    versao: VERSAO,
    canal: cfg.CANAL,
    modo: cfg.BROTO_INSTALACAO ?? 'nenhum',
    busca: d.buscaAtualizacao ?? fetch,
    ...(d.existeArquivo ? { existe: d.existeArquivo } : {}),
    ...(d.horaAgora ? { hora: d.horaAgora } : {}),
    log: (t) => log.info(t),
  })
  if (cfg.BROTO_INSTALACAO) {
    atualizador.limpaPedidoVelho()
    const tique = () =>
      void atualizador.tique().catch((e) => log.warn('update', { erro: (e as Error).message }))
    relogios.depois(tique, 2 * 60_000)
    relogios.aCada(tique, 15 * 60_000)
  }

  const w = new Hono<{ Variables: Vars }>()

  w.use('*', async (c, next) => {
    const p = pessoaDoPedido(c, db)
    if (!p) throw new ErroPedido(401, 'Sign in to your account.')
    const wsId = c.req.param('ws') ?? ''
    const cargo = db.cargo(wsId, p.id)
    const ws = db.workspace(wsId)
    if (!cargo || !ws) throw new ErroPedido(404, 'Workspace not found.')
    c.set('pessoa', p)
    c.set('workspace', ws)
    c.set('cargo', cargo)
    if (!chaves.has(`${ws.id}:carregado`)) {
      await carregaChaves(ws.id)
      chaves.set(`${ws.id}:carregado`, '1')
    }
    await next()
  })

  const { precoDe, donoDe, usoDaPessoa, validaOrganizacao } = criaUso(db)
  const previas =
    d.previas ??
    new PreviasDeLink({
      proibidos: ['localhost', '127.0.0.1', '::1', '0.0.0.0'].map((h) => `${h}:${cfg.PORT}`),
    })

  const voz = criaVoz({
    db,
    cfg,
    log,
    chaves,
    ambiente,
    ...(d.vozLocal ? { vozLocal: d.vozLocal } : {}),
    ...(d.buscaVoz ? { buscaVoz: d.buscaVoz } : {}),
  })

  const nuvens = d.nuvens ?? criaNuvens()

  relogios.aCada(() => db.expiraGravacoes(), 60_000)
  const liga = criaLiga({ db, apps, avisa })

  const { entregaGithub, vigiaGithub, avisoRotinaGithub, ligaFerramentasGithub } = criaGithub({
    db,
    apps,
    motor,
    relogios,
    travaDeDisco,
    avisa,
    liga,
    busca: d.buscaGithub ?? fetch,
  })

  const githubApp: GithubApp = {
    token: (ws) => fundo.githubApp.token(ws),
    estado: (ws) => fundo.githubApp.estado(ws),
  }
  tokenGithub = githubApp.token

  const fundo = registraRotas({
    app,
    w,
    cfg,
    db,
    cifra,
    log,
    erros,
    avisa,
    motor,
    eu,
    buscaAuditoria: d.fetch ?? fetch,
    empurraPush,
    enviador,
    chaves,
    carregaChaves,
    ambiente,
    voz,
    telegram,
    ganchosGestao,
    precoDe,
    donoDe,
    validaOrganizacao,
    buscaGithub: d.buscaGithub,
    tokenGithub: (ws) => apps.tokenGithubDoTime(ws),
    maquinas,
    nuvens,
    apps,
    liga,
    githubApp,
    relogios,
    loginsClaude,
    buscaLocal: d.buscaLocal,
    txt: d.txt,
    central,
    avisoRotinaGithub,
    disco: d.disco,
    travaDeDisco,
    agendaGoogle: d.agendaGoogle,
    seguro,
    ipDe,
    previas,
    usoDaPessoa,
    porTokenIp,
    doApp,
    dirMaquina: DIR_MAQUINA,
    atualizador,
    porIp,
    porConta,
    porVerPareamento,
    totp,
    pedidosDeSenha,
    metricas,
    entregaGithub,
    ligaFerramentasGithub,
    ...permissoesDoPedido,
  })

  app.route('/api/w/:ws', w)

  app.all('/.well-known/*', (c) => c.json({ erro: tr(c, 'Not found.') }, 404))

  app.all('/api/*', (c) => c.json({ erro: tr(c, 'Not found.') }, 404))

  if (cfg.WEB_DIR) {
    app.use('/*', serveStatic({ root: cfg.WEB_DIR }))
    app.get('*', serveStatic({ root: cfg.WEB_DIR, rewriteRequestPath: () => '/index.html' }))
  }

  const { maquinaDoTime, religaMaquinas } = criaMaquinaDoTime({ db, cfg, cifra, log, maquinas, avisa })

  const confereContasIaAntigas = () => {
    for (const w of db.todosWorkspaces()) fundo.confereEnderecosContasIa(w.id)
  }

  return {
    app,
    encerra: () => encerraTudo(relogios, [motor, telegram, maquinas, apps]),
    motor,
    travaDeDisco,
    central,
    apps,
    maquinas,
    religaMaquinas,
    confereContasIaAntigas,
    githubApp,
    vigiaGithub,
    enviaAgendadas: fundo.enviaAgendadas,
    avisaReunioesComecando: fundo.avisaReunioesComecando,
    entregaGithub,
    avisa,
    reverificaDominiosSso: fundo.reverificaDominiosSso,
    telegram,
  }
}
