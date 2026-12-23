import { totalmem } from 'node:os'
import { type Config, conexoesStdio, execucoesSimultaneas, provedoresDoMotor } from '@broto/config'
import type { Banco } from '@broto/db'
import { Apps, type GanchosGestao, Motor } from '@broto/motor'
import { type Aviso, type Conexao, descreveErro, type Id, type Workspace } from '@broto/tipos'
import type { Cifra } from '../cifra'
import type { Enviador } from '../email'
import { ipPrivadoLiberado } from '../enderecoLocal'
import type { Central } from '../eventos'
import type { Campos } from '../falha'
import { idiomaDaPessoa, traduzNoIdioma } from '../http/idioma'
import type { CentralMaquinas } from '../maquinas'
import type { Log } from '../observabilidade'
import type { criaContasIa } from './contasIa'

export interface DepsApps {
  db: Banco
  cfg: Config
  cifra: Cifra
  central: Central
  tokenGithubApp: (ws: Id) => Promise<string>
}

export function criaApps({ db, cfg, cifra, central, tokenGithubApp }: DepsApps) {
  return new Apps({
    db,
    publicUrl: cfg.PUBLIC_URL,
    stdio: conexoesStdio(cfg),
    avisa: (ws, a) => central.avisa(ws, a),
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
        const v = db.segredo(ws, n)
        return v ? await cifra.decifra(v).catch(() => undefined) : undefined
      },
      grava: async (ws, n, v) => db.guardaSegredo(ws, n, await cifra.cifra(v)),
    },
  })
}

export interface DepsMotor {
  db: Banco
  cfg: Config
  cifra: Cifra
  apps: Apps
  maquinas: CentralMaquinas
  chaves: Map<string, string>
  ambiente: Record<string, string | undefined>
  contas: ReturnType<typeof criaContasIa>
  ganchos: GanchosGestao
  avisa: (ws: Id, a: Aviso) => void
  registraErro: (wsId: Id, erro: { tipo: string; mensagem: string }, onde: string) => void
  log: Log
  maquinaDoTime: (ws: Workspace) => Promise<Id | null>
}

export function criaMotor(d: DepsMotor) {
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
      ambiente[n] ||
      undefined,
    contas: { contaPara, marcaConta, contaOk },
    ...provedoresDoMotor(cfg),
    paralelas: execucoesSimultaneas(cfg.EXECUCOES_SIMULTANEAS, totalmem()),
    repeticao: {
      repeticoes: cfg.PROVEDOR_REPETICOES,
      recuoMs: cfg.PROVEDOR_RECUO_MS,
      recuoMaxMs: cfg.PROVEDOR_RECUO_MAX_MS,
    },
    limiteFerramentas: cfg.FERRAMENTAS_LIMITE,
    ...(cfg.MEMORIA_EMBEDDINGS === 'ligado' ? { embeddings: { modelo: cfg.MEMORIA_EMBEDDING_MODELO } } : {}),
    openaiBase: cfg.OPENAI_BASE_URL,
    redeContasIa: (base) => {
      const liberado = cfg.CONTAS_IA_REDE_PRIVADA ? ipPrivadoLiberado(base) : null
      return { excecoes: liberado ? [liberado] : [] }
    },
    maquinas: d.maquinas,
    maquinaPadrao: d.maquinaDoTime,
    registraErro: d.registraErro,
    log: d.log,
    cofre: async (id) => {
      const v = db.valorCofre(id)
      return v ? await cifra.decifra(v) : null
    },
    ganchos: d.ganchos,
    comandos: { segundos: cfg.COMANDO_TIMEOUT_S, maxSaidaKb: cfg.COMANDO_MAX_SAIDA_KB },
    enderecoPonte: () => cfg.ENDERECO_INTERNO ?? `http://localhost:${cfg.PORT}`,
  })
}

export interface DepsGanchos {
  ganchos: GanchosGestao
  db: Banco
  cfg: Config
  enviador: Enviador | null
  log: Log
  apps: Apps
  maquinas: CentralMaquinas
  avisa: (ws: Id, a: Aviso) => void
}

export function preencheGanchosGestao({
  ganchos,
  db,
  cfg,
  enviador,
  log,
  apps,
  maquinas,
  avisa,
}: DepsGanchos) {
  ganchos.convidou = (cv, ws, quem) => {
    if (!enviador) return
    const convidante = quem ? db.pessoa(quem) : null
    const t = (texto: string, campos?: Campos) => traduzNoIdioma(idiomaDaPessoa(convidante), texto, campos)
    const campos = {
      inviter: convidante?.nome || t('Someone'),
      workspace: ws.nome,
      link: `${cfg.PUBLIC_URL}/convite/${cv.token}`,
    }
    enviador({
      para: cv.email,
      assunto: t('{inviter} invited you to {workspace} on broto.chat', campos),
      texto: t(
        '{inviter} invited you to the team {workspace}, where people and agents work together.\n\nJoin here:\n{link}',
        campos,
      ),
    }).catch((e) => log.error('convite', { erro: descreveErro(e) }))
  }
  ganchos.conexaoMudou = (cx, ligar) => {
    void apps
      .fecha(cx.id)
      .then(async () => {
        if (!ligar) return
        const nova = await apps.testa(cx)
        avisa(cx.workspaceId, { tipo: 'conexao', conexao: nova })
      })
      .catch((e) => log.error('app', { erro: descreveErro(e) }))
  }
  void apps.corrigeEnderecosAntigos().catch((e) => log.error('app', { erro: descreveErro(e) }))
  ganchos.conexaoApagada = (cx) => {
    void apps.fecha(cx.id).catch(() => {})
  }
  ganchos.maquinaApagada = (m) => maquinas.remove(m)
}

export function criaLiga({ db, apps, avisa }: { db: Banco; apps: Apps; avisa: (ws: Id, a: Aviso) => void }) {
  return async (conexao: Conexao) => {
    if (conexao.autenticacao === 'oauth') {
      try {
        const url = await apps.comecaEntrada(conexao)
        return { conexao: db.conexao(conexao.id) ?? conexao, entrar: url }
      } catch (erro) {
        const nova = db.atualizaConexao(conexao.id, {
          estado: 'error',
          erro: (erro as Error).message.slice(0, 300),
        })
        if (nova) avisa(nova.workspaceId, { tipo: 'conexao', conexao: nova })
        return { conexao: nova ?? conexao, entrar: null }
      }
    }
    return { conexao: await apps.testa(conexao), entrar: null }
  }
}
