import { totalmem } from 'node:os'
import { type Config, engineProviders, simultaneousRuns, stdioConnections } from '@broto/config'
import type { Db } from '@broto/db'
import { Apps, type GanchosGestao, Motor } from '@broto/engine'
import { type Connection, describeError, type Id, type Notice, type Workspace } from '@broto/types'
import type { Cipher } from '../cipher'
import type { Sender } from '../email'
import type { Central } from '../events'
import type { Fields } from '../failure'
import { personLanguage, translateInLanguage } from '../http/language'
import { privateReleasedIp } from '../localAddress'
import type { CentralMachines } from '../machines'
import type { Log } from '../observability'
import { type createAiAccounts, environmentFor } from './aiAccounts'

export interface DepsApps {
  db: Db
  cfg: Config
  cifra: Cipher
  central: Central
  tokenGithubApp: (ws: Id) => Promise<string>
}

export function createApps({ db, cfg, cifra, central, tokenGithubApp }: DepsApps) {
  return new Apps({
    db,
    publicUrl: cfg.PUBLIC_URL,
    stdio: stdioConnections(cfg),
    avisa: (ws, a) => central.notify(ws, a),
    rede: {
      excecoes: [
        ...cfg.CONEXOES_REDE_INTERNA,
        ...(['127.0.0.1', '::1', 'localhost'].includes(cfg.HOST) ? ['localhost', '127.0.0.1', '::1'] : []),
      ],
      proibidos: ['localhost', '127.0.0.1', '::1', '0.0.0.0'].map((h) => `${h}:${cfg.PORT}`),
    },
    tokenGithubApp,
    cofre: {
      le: async (ws, n) => {
        const v = db.secret(ws, n)
        return v ? await cifra.decifra(v).catch(() => undefined) : undefined
      },
      grava: async (ws, n, v) => db.saveSecret(ws, n, await cifra.cifra(v)),
    },
  })
}

export interface DepsEngine {
  db: Db
  cfg: Config
  cifra: Cipher
  apps: Apps
  maquinas: CentralMachines
  chaves: Map<string, string>
  ambiente: Record<string, string | undefined>
  contas: ReturnType<typeof createAiAccounts>
  ganchos: GanchosGestao
  avisa: (ws: Id, a: Notice) => void
  registraErro: (wsId: Id, error: { tipo: string; mensagem: string }, where: string) => void
  log: Log
  maquinaDoTime: (ws: Workspace) => Promise<Id | null>
}

export function createEngine(d: DepsEngine) {
  const { db, cfg, cifra, chaves, ambiente } = d
  const { contaPara, marcaConta, contaOk, enderecoLocalDaConta } = d.contas
  return new Motor({
    apps: d.apps,
    db,
    dataDir: cfg.DATA_DIR,
    urlPublica: cfg.PUBLIC_URL,
    avisa: d.avisa,
    chave: (ws, n) =>
      (n === 'OLLAMA_URL' && enderecoLocalDaConta(ws)) ||
      chaves.get(`${ws}:${n}`) ||
      environmentFor(db, ambiente, chaves, ws)[n] ||
      undefined,
    openaiKeyWithheld: (ws) => Boolean(ambiente.OPENAI_API_KEY) && !db.hasServerOwner(ws),
    contas: { contaPara, marcaConta, contaOk },
    ...engineProviders(cfg),
    paralelas: simultaneousRuns(cfg.EXECUCOES_SIMULTANEAS, totalmem()),
    repeticao: {
      repeticoes: cfg.PROVEDOR_REPETICOES,
      recuoMs: cfg.PROVEDOR_RECUO_MS,
      recuoMaxMs: cfg.PROVEDOR_RECUO_MAX_MS,
    },
    limiteFerramentas: cfg.FERRAMENTAS_LIMITE,
    ...(cfg.MEMORIA_EMBEDDINGS === 'ligado' ? { embeddings: { modelo: cfg.MEMORIA_EMBEDDING_MODELO } } : {}),
    openaiBase: cfg.OPENAI_BASE_URL,
    redeContasIa: (base) => {
      const released = cfg.CONTAS_IA_REDE_PRIVADA ? privateReleasedIp(base) : null
      return { excecoes: released ? [released] : [] }
    },
    maquinas: d.maquinas,
    maquinaPadrao: d.maquinaDoTime,
    registraErro: d.registraErro,
    log: d.log,
    cofre: async (id) => {
      const v = db.vaultValue(id)
      return v ? await cifra.decifra(v) : null
    },
    ganchos: d.ganchos,
    comandos: { segundos: cfg.COMANDO_TIMEOUT_S, maxSaidaKb: cfg.COMANDO_MAX_SAIDA_KB },
    enderecoPonte: () => cfg.ENDERECO_INTERNO ?? `http://localhost:${cfg.PORT}`,
  })
}

export interface DepsHooks {
  ganchos: GanchosGestao
  db: Db
  cfg: Config
  enviador: Sender | null
  log: Log
  apps: Apps
  maquinas: CentralMachines
  avisa: (ws: Id, a: Notice) => void
}

export function fillManagementHooks({ ganchos, db, cfg, enviador, log, apps, maquinas, avisa }: DepsHooks) {
  ganchos.convidou = (cv, ws, who) => {
    if (!enviador) return
    const convidante = who ? db.person(who) : null
    const t = (text: string, fields?: Fields) => translateInLanguage(personLanguage(convidante), text, fields)
    const fields = {
      inviter: convidante?.nome || t('Someone'),
      workspace: ws.nome,
      link: `${cfg.PUBLIC_URL}/convite/${cv.token}`,
    }
    enviador({
      para: cv.email,
      assunto: t('{inviter} invited you to {workspace} on broto.chat', fields),
      texto: t(
        '{inviter} invited you to the team {workspace}, where people and agents work together.\n\nJoin here:\n{link}',
        fields,
      ),
    }).catch((e) => log.error('convite', { erro: describeError(e) }))
  }
  ganchos.conexaoMudou = (cx, enable) => {
    void apps
      .close(cx.id)
      .then(async () => {
        if (!enable) return
        const fresh = await apps.test(cx)
        avisa(cx.workspaceId, { tipo: 'conexao', conexao: fresh })
      })
      .catch((e) => log.error('app', { erro: describeError(e) }))
  }
  void apps.fixOldAddresses().catch((e) => log.error('app', { erro: describeError(e) }))
  ganchos.conexaoApagada = (cx) => {
    void apps.close(cx.id).catch(() => {})
  }
  ganchos.maquinaApagada = (m) => maquinas.remove(m)
}

export function createBindings({
  db,
  apps,
  avisa,
}: {
  db: Db
  apps: Apps
  avisa: (ws: Id, a: Notice) => void
}) {
  return async (connection: Connection, personId: Id) => {
    if (connection.autenticacao === 'oauth') {
      try {
        const url = await apps.startInput(connection, personId)
        return { conexao: db.connection(connection.id) ?? connection, entrar: url }
      } catch (error) {
        const fresh = db.updateConnection(connection.id, {
          estado: 'error',
          erro: (error as Error).message.slice(0, 300),
        })
        if (fresh) avisa(fresh.workspaceId, { tipo: 'conexao', conexao: fresh })
        return { conexao: fresh ?? connection, entrar: null }
      }
    }
    return { conexao: await apps.test(connection), entrar: null }
  }
}
