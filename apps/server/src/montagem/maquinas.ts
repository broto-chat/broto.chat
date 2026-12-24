import type { Config } from '@broto/config'
import type { Banco } from '@broto/db'
import type { Motor } from '@broto/motor'
import { canApprove, describeError, type Id, type Notice, permissionsOf, type Workspace } from '@broto/tipos'
import type { Cifra } from '../cifra'
import { laco } from '../enderecoLocal'
import type { Central } from '../eventos'
import type { Permissoes } from '../http/contexto'
import { CentralMaquinas, hashToken, novoToken } from '../maquinas'
import type { Log } from '../observabilidade'

export function criaQuemDecideAgente(db: Banco, contextoDe: Permissoes['contextoDe']) {
  return (wsId: Id, pessoaId: Id, agenteId: Id, maquinasVale: boolean) => {
    const ws = db.workspace(wsId)
    const a = db.agente(agenteId)
    if (!ws || !a || a.workspaceId !== wsId || !db.cargo(wsId, pessoaId)) return false
    const perms = permissionsOf(contextoDe(ws, pessoaId))
    return (
      (maquinasVale && perms.has('maquinas.gerenciar')) || canApprove(pessoaId, a, db.setores(wsId), perms)
    )
  }
}

export interface DepsMaquinas {
  db: Banco
  cfg: Config
  central: Central
  log: Log
  motor: () => Motor
  quemDecideAgente: ReturnType<typeof criaQuemDecideAgente>
}

export function criaMaquinas({ db, cfg, central, log, motor, quemDecideAgente }: DepsMaquinas) {
  return new CentralMaquinas({
    db,
    avisa: (ws, a) => central.avisa(ws, a),
    enderecoInterno: () => cfg.ENDERECO_INTERNO ?? `http://localhost:${cfg.PORT}`,
    dataDir: cfg.DATA_DIR,
    programaMaquina: cfg.MAQUINA_BIN,
    esperaMs: cfg.MAQUINA_ESPERA_S * 1000,
    podeAssumir: (wsId, pessoaId, agenteId) => quemDecideAgente(wsId, pessoaId, agenteId, true),
    aoDevolver: ({ workspaceId, agenteId, pessoaId }) => {
      if (!quemDecideAgente(workspaceId, pessoaId, agenteId, false)) return
      for (const ap of db.aprovacoes(workspaceId, 'pending')) {
        if (ap.agenteId !== agenteId || ap.ferramenta !== 'pedir_ajuda_na_tela') continue
        db.respondeAprovacao(ap.id, 'feito')
        try {
          motor().decide(ap.id, 'approved', pessoaId, 'conversation')
        } catch (e) {
          log.warn('screen help', { erro: describeError(e) })
        }
      }
    },
    origemPermitida: (origem, host) => {
      try {
        const o = new URL(origem)
        return (
          o.origin === new URL(cfg.PUBLIC_URL).origin ||
          (host !== null && o.host === host) ||
          (laco(new URL(cfg.PUBLIC_URL).hostname) && laco(o.hostname))
        )
      } catch {
        return false
      }
    },
  })
}

export interface DepsMaquinaDoTime {
  db: Banco
  cfg: Config
  cifra: Cifra
  log: Log
  maquinas: CentralMaquinas
  avisa: (ws: Id, a: Notice) => void
}

export function criaMaquinaDoTime({ db, cfg, cifra, log, maquinas, avisa }: DepsMaquinaDoTime) {
  const criandoMaquina = new Map<Id, Promise<Id | null>>()
  const criaMaquinaDoServidor = async (wsId: Id): Promise<Id | null> => {
    let m = db.maquinas(wsId).find((x) => x.tipo === 'server')
    if (!m) {
      const token = novoToken()
      const nova = db.criaMaquina(
        { workspaceId: wsId, nome: 'Este servidor', tipo: 'server' },
        hashToken(token),
      )
      try {
        db.guardaSegredo(wsId, `maquina:${nova.id}`, await cifra.cifra(token))
        maquinas.ligaNoServidor(nova, token)
      } catch (e) {
        db.apagaMaquina(nova.id)
        log.warn('team machine', { erro: describeError(e) })
        return null
      }
      db.registra({
        workspaceId: wsId,
        tipo: 'maquina.criada',
        atorTipo: 'system',
        atorId: null,
        resumo: 'Turned on the machine Este servidor for the agents',
        dados: { maquinaId: nova.id, tipo: 'servidor' },
      })
      avisa(wsId, { tipo: 'maquina', maquina: nova })
      m = nova
    }
    db.atualizaWorkspace(wsId, { ajustes: { maquinaPadraoId: m.id } })
    avisa(wsId, { tipo: 'workspace' })
    for (let i = 0; i < 40 && !maquinas.ligada(m.id); i++) await Bun.sleep(250)
    return m.id
  }
  const maquinaDoTime = async (ws: Workspace): Promise<Id | null> => {
    const escolhida = db.workspace(ws.id)?.ajustes.maquinaPadraoId
    if (escolhida !== undefined) return escolhida
    if (cfg.BROTO_INSTALACAO !== 'vps' || !cfg.MAQUINA_BIN) return null
    let p = criandoMaquina.get(ws.id)
    if (!p) {
      p = criaMaquinaDoServidor(ws.id).finally(() => criandoMaquina.delete(ws.id))
      criandoMaquina.set(ws.id, p)
    }
    return p
  }
  const religaMaquinas = async () => {
    for (const w of db.todosWorkspaces())
      for (const m of db.maquinas(w.id)) {
        if (m.tipo !== 'server') continue
        const t = db.segredo(w.id, `maquina:${m.id}`)
        if (t) maquinas.ligaNoServidor(m, await cifra.decifra(t))
      }
  }
  return { maquinaDoTime, religaMaquinas }
}
