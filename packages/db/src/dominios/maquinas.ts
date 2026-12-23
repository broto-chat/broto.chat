import type { DevolucaoTela, Id, Maquina } from '@broto/tipos'
import { BaseBanco } from '../base'
import { novoId, paraMaquina } from '../linhas'

export class Maquinas extends BaseBanco {
  criaMaquina(d: Pick<Maquina, 'workspaceId' | 'nome' | 'tipo'>, tokenHash: string): Maquina {
    const id = novoId()
    this.roda(
      'INSERT INTO machines (id, workspace_id, name, type, token_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      id,
      d.workspaceId,
      d.nome.trim(),
      d.tipo,
      tokenHash,
      Date.now(),
    )
    return this.maquina(id) as Maquina
  }

  registraDevolucaoTela(d: { workspaceId: Id; maquinaId: Id; agenteId: Id; pessoaId: Id; em: number }) {
    this.roda(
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

  devolucaoTela(workspaceId: Id, maquinaId: Id, agenteId: Id): DevolucaoTela | null {
    const l = this.um(
      'SELECT person_id, returned_at FROM screen_returns WHERE workspace_id = ? AND machine_id = ? AND agent_id = ?',
      workspaceId,
      maquinaId,
      agenteId,
    ) as { person_id: string | null; returned_at: number } | null
    return l ? { pessoaId: l.person_id, em: l.returned_at } : null
  }

  maquina(id: Id): Maquina | null {
    const l = this.um('SELECT * FROM machines WHERE id = ?', id)
    return l ? paraMaquina(l) : null
  }

  maquinaPorToken(tokenHash: string): Maquina | null {
    const l = this.um('SELECT * FROM machines WHERE token_hash = ?', tokenHash)
    return l ? paraMaquina(l) : null
  }

  maquinas(workspaceId: Id): Maquina[] {
    return this.todos('SELECT * FROM machines WHERE workspace_id = ? ORDER BY created_at', workspaceId).map(
      paraMaquina,
    )
  }

  atualizaMaquina(
    id: Id,
    d: Partial<
      Pick<Maquina, 'nome' | 'estado' | 'sistema' | 'ultimoSinal' | 'saiuSemAviso' | 'erro' | 'nuvem'>
    > & {
      tokenHash?: string
    },
  ): Maquina | null {
    const m = this.maquina(id)
    if (!m) return null
    const x = { ...m, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)) }
    this.roda(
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
    if (d.tokenHash) this.roda('UPDATE machines SET token_hash = ? WHERE id = ?', d.tokenHash, id)
    return this.maquina(id)
  }

  apagaMaquina(id: Id) {
    this.roda('UPDATE agents SET machine_id = NULL WHERE machine_id = ?', id)
    this.roda('DELETE FROM machines WHERE id = ?', id)
  }
}
