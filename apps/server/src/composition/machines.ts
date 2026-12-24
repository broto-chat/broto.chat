import type { Config } from '@broto/config'
import type { Db } from '@broto/db'
import type { Motor } from '@broto/engine'
import { canApprove, describeError, type Id, type Notice, permissionsOf, type Workspace } from '@broto/types'
import type { Cipher } from '../cipher'
import type { Central } from '../events'
import type { Permissions } from '../http/context'
import { loop } from '../localAddress'
import { CentralMachines, hashToken, newToken } from '../machines'
import type { Log } from '../observabilidade'

export function createAgentDecider(db: Db, contextOf: Permissions['contextoDe']) {
  return (wsId: Id, personId: Id, agentId: Id, validMachines: boolean) => {
    const ws = db.workspace(wsId)
    const a = db.agent(agentId)
    if (!ws || !a || a.workspaceId !== wsId || !db.role(wsId, personId)) return false
    const permissionSet = permissionsOf(contextOf(ws, personId))
    return (
      (validMachines && permissionSet.has('maquinas.gerenciar')) ||
      canApprove(personId, a, db.departments(wsId), permissionSet)
    )
  }
}

export interface DepsMachines {
  db: Db
  cfg: Config
  central: Central
  log: Log
  motor: () => Motor
  quemDecideAgente: ReturnType<typeof createAgentDecider>
}

export function createMachines({ db, cfg, central, log, motor, quemDecideAgente }: DepsMachines) {
  return new CentralMachines({
    db,
    avisa: (ws, a) => central.notify(ws, a),
    enderecoInterno: () => cfg.ENDERECO_INTERNO ?? `http://localhost:${cfg.PORT}`,
    dataDir: cfg.DATA_DIR,
    programaMaquina: cfg.MAQUINA_BIN,
    esperaMs: cfg.MAQUINA_ESPERA_S * 1000,
    podeAssumir: (wsId, personId, agentId) => quemDecideAgente(wsId, personId, agentId, true),
    aoDevolver: ({ workspaceId, agenteId, pessoaId }) => {
      if (!quemDecideAgente(workspaceId, pessoaId, agenteId, false)) return
      for (const approval of db.approvals(workspaceId, 'pending')) {
        if (approval.agenteId !== agenteId || approval.ferramenta !== 'pedir_ajuda_na_tela') continue
        db.replyApproval(approval.id, 'feito')
        try {
          motor().decide(approval.id, 'approved', pessoaId, 'conversation')
        } catch (e) {
          log.warn('screen help', { erro: describeError(e) })
        }
      }
    },
    origemPermitida: (origin, host) => {
      try {
        const o = new URL(origin)
        return (
          o.origin === new URL(cfg.PUBLIC_URL).origin ||
          (host !== null && o.host === host) ||
          (loop(new URL(cfg.PUBLIC_URL).hostname) && loop(o.hostname))
        )
      } catch {
        return false
      }
    },
  })
}

export interface TeamDepsMachine {
  db: Db
  cfg: Config
  cifra: Cipher
  log: Log
  maquinas: CentralMachines
  avisa: (ws: Id, a: Notice) => void
}

export function createTeamMachine({ db, cfg, cifra, log, maquinas, avisa }: TeamDepsMachine) {
  const creatingMachine = new Map<Id, Promise<Id | null>>()
  const createServerMachine = async (wsId: Id): Promise<Id | null> => {
    let m = db.machines(wsId).find((x) => x.tipo === 'server')
    if (!m) {
      const token = newToken()
      const fresh = db.createMachine(
        { workspaceId: wsId, nome: 'Este servidor', tipo: 'server' },
        hashToken(token),
      )
      try {
        db.saveSecret(wsId, `maquina:${fresh.id}`, await cifra.cifra(token))
        maquinas.enableInServer(fresh, token)
      } catch (e) {
        db.deleteMachine(fresh.id)
        log.warn('team machine', { erro: describeError(e) })
        return null
      }
      db.register({
        workspaceId: wsId,
        tipo: 'maquina.criada',
        atorTipo: 'system',
        atorId: null,
        resumo: 'Turned on the machine Este servidor for the agents',
        dados: { maquinaId: fresh.id, tipo: 'servidor' },
      })
      avisa(wsId, { tipo: 'maquina', maquina: fresh })
      m = fresh
    }
    db.updateWorkspace(wsId, { ajustes: { maquinaPadraoId: m.id } })
    avisa(wsId, { tipo: 'workspace' })
    for (let i = 0; i < 40 && !maquinas.ligada(m.id); i++) await Bun.sleep(250)
    return m.id
  }
  const teamMachine = async (ws: Workspace): Promise<Id | null> => {
    const escolhida = db.workspace(ws.id)?.ajustes.maquinaPadraoId
    if (escolhida !== undefined) return escolhida
    if (cfg.BROTO_INSTALACAO !== 'vps' || !cfg.MAQUINA_BIN) return null
    let p = creatingMachine.get(ws.id)
    if (!p) {
      p = createServerMachine(ws.id).finally(() => creatingMachine.delete(ws.id))
      creatingMachine.set(ws.id, p)
    }
    return p
  }
  const reconnectMachines = async () => {
    for (const w of db.allWorkspaces())
      for (const m of db.machines(w.id)) {
        if (m.tipo !== 'server') continue
        const t = db.secret(w.id, `maquina:${m.id}`)
        if (t) maquinas.enableInServer(m, await cifra.decifra(t))
      }
  }
  return { maquinaDoTime: teamMachine, religaMaquinas: reconnectMachines }
}
