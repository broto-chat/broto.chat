import type { Id, Machine, ScreenReturn } from '@broto/tipos'
import { BaseDatabase } from '../base'
import { newId, toMachine } from '../lines'

export class Machines extends BaseDatabase {
  createMachine(d: Pick<Machine, 'workspaceId' | 'nome' | 'tipo'>, tokenHash: string): Machine {
    const id = newId()
    this.exec(
      'INSERT INTO machines (id, workspace_id, name, type, token_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      id,
      d.workspaceId,
      d.nome.trim(),
      d.tipo,
      tokenHash,
      Date.now(),
    )
    return this.machine(id) as Machine
  }

  registerScreenReturn(d: { workspaceId: Id; maquinaId: Id; agenteId: Id; pessoaId: Id; em: number }) {
    this.exec(
      `INSERT INTO screen_returns (machine_id, agent_id, workspace_id, person_id, returned_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (machine_id, agent_id) DO UPDATE SET workspace_id = excluded.workspace_id,
        person_id = excluded.person_id, returned_at = excluded.returned_at`,
      d.maquinaId,
      d.agenteId,
      d.workspaceId,
      d.pessoaId,
      d.em,
    )
  }

  screenReturn(workspaceId: Id, machineId: Id, agentId: Id): ScreenReturn | null {
    const l = this.um(
      'SELECT person_id, returned_at FROM screen_returns WHERE workspace_id = ? AND machine_id = ? AND agent_id = ?',
      workspaceId,
      machineId,
      agentId,
    ) as { person_id: string | null; returned_at: number } | null
    return l ? { pessoaId: l.person_id, em: l.returned_at } : null
  }

  machine(id: Id): Machine | null {
    const l = this.um('SELECT * FROM machines WHERE id = ?', id)
    return l ? toMachine(l) : null
  }

  machineByToken(tokenHash: string): Machine | null {
    const l = this.um('SELECT * FROM machines WHERE token_hash = ?', tokenHash)
    return l ? toMachine(l) : null
  }

  machines(workspaceId: Id): Machine[] {
    return this.all('SELECT * FROM machines WHERE workspace_id = ? ORDER BY created_at', workspaceId).map(
      toMachine,
    )
  }

  updateMachine(
    id: Id,
    d: Partial<
      Pick<Machine, 'nome' | 'estado' | 'sistema' | 'ultimoSinal' | 'saiuSemAviso' | 'erro' | 'nuvem'>
    > & {
      tokenHash?: string
    },
  ): Machine | null {
    const m = this.machine(id)
    if (!m) return null
    const x = { ...m, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)) }
    this.exec(
      'UPDATE machines SET name = ?, state = ?, os = ?, last_signal = ?, left_without_notice = ?, error = ?, cloud = ? WHERE id = ?',
      x.nome,
      x.estado,
      x.sistema ? JSON.stringify(x.sistema) : null,
      x.ultimoSinal,
      x.saiuSemAviso ? 1 : 0,
      x.erro,
      x.nuvem ? JSON.stringify(x.nuvem) : null,
      id,
    )
    if (d.tokenHash) this.exec('UPDATE machines SET token_hash = ? WHERE id = ?', d.tokenHash, id)
    return this.machine(id)
  }

  deleteMachine(id: Id) {
    this.exec('UPDATE agents SET machine_id = NULL WHERE machine_id = ?', id)
    this.exec('DELETE FROM machines WHERE id = ?', id)
  }
}
