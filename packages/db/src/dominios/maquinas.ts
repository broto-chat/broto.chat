import type { DevolucaoTela, Id, Maquina } from '@broto/tipos'
import { BaseBanco } from '../base'
import { novoId, paraMaquina } from '../linhas'

export class Maquinas extends BaseBanco {
  criaMaquina(d: Pick<Maquina, 'workspaceId' | 'nome' | 'tipo'>, tokenHash: string): Maquina {
    const id = novoId()
    this.roda(
      'INSERT INTO maquinas (id, workspace_id, nome, tipo, token_hash, criado_em) VALUES (?, ?, ?, ?, ?, ?)',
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
      `INSERT INTO tela_devolucoes (maquina_id, agente_id, workspace_id, pessoa_id, devolvida_em)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (maquina_id, agente_id) DO UPDATE SET workspace_id = excluded.workspace_id,
        pessoa_id = excluded.pessoa_id, devolvida_em = excluded.devolvida_em`,
      d.maquinaId,
      d.agenteId,
      d.workspaceId,
      d.pessoaId,
      d.em,
    )
  }

  devolucaoTela(workspaceId: Id, maquinaId: Id, agenteId: Id): DevolucaoTela | null {
    const l = this.um(
      'SELECT pessoa_id, devolvida_em FROM tela_devolucoes WHERE workspace_id = ? AND maquina_id = ? AND agente_id = ?',
      workspaceId,
      maquinaId,
      agenteId,
    ) as { pessoa_id: string | null; devolvida_em: number } | null
    return l ? { pessoaId: l.pessoa_id, em: l.devolvida_em } : null
  }

  maquina(id: Id): Maquina | null {
    const l = this.um('SELECT * FROM maquinas WHERE id = ?', id)
    return l ? paraMaquina(l) : null
  }

  maquinaPorToken(tokenHash: string): Maquina | null {
    const l = this.um('SELECT * FROM maquinas WHERE token_hash = ?', tokenHash)
    return l ? paraMaquina(l) : null
  }

  maquinas(workspaceId: Id): Maquina[] {
    return this.todos('SELECT * FROM maquinas WHERE workspace_id = ? ORDER BY criado_em', workspaceId).map(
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
      'UPDATE maquinas SET nome = ?, estado = ?, sistema = ?, ultimo_sinal = ?, saiu_sem_aviso = ?, erro = ?, nuvem = ? WHERE id = ?',
      x.nome,
      x.estado,
      x.sistema ? JSON.stringify(x.sistema) : null,
      x.ultimoSinal,
      x.saiuSemAviso ? 1 : 0,
      x.erro,
      x.nuvem ? JSON.stringify(x.nuvem) : null,
      id,
    )
    if (d.tokenHash) this.roda('UPDATE maquinas SET token_hash = ? WHERE id = ?', d.tokenHash, id)
    return this.maquina(id)
  }

  apagaMaquina(id: Id) {
    this.roda('UPDATE agentes SET maquina_id = NULL WHERE maquina_id = ?', id)
    this.roda('DELETE FROM maquinas WHERE id = ?', id)
  }
}
