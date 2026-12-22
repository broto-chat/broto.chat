import type { AnexoDaHabilidade, Id } from '@broto/tipos'
import type { Banco } from './index'

export const MIGRACAO_ANEXOS = `
  CREATE TABLE habilidade_anexos (
    habilidade_id TEXT NOT NULL REFERENCES habilidades(id) ON DELETE CASCADE,
    caminho TEXT NOT NULL,
    conteudo TEXT NOT NULL,
    PRIMARY KEY (habilidade_id, caminho)
  );
`

export class TabelaAnexos {
  constructor(private readonly banco: Banco) {}

  lista(habilidadeId: Id): AnexoDaHabilidade[] {
    return (
      this.banco.sql
        .query('SELECT path, content FROM skill_attachments WHERE skill_id = ? ORDER BY path')
        .all(habilidadeId) as { path: string; content: string }[]
    ).map((l) => ({ caminho: String(l.path), conteudo: String(l.content) }))
  }

  quantos(habilidadeIds: Id[]): Map<Id, number> {
    const contagem = new Map<Id, number>()
    if (!habilidadeIds.length) return contagem
    const linhas = this.banco.sql
      .query(
        `SELECT skill_id, COUNT(*) AS n FROM skill_attachments WHERE skill_id IN (${habilidadeIds.map(() => '?').join(', ')}) GROUP BY skill_id`,
      )
      .all(...habilidadeIds) as { skill_id: string; n: number }[]
    for (const l of linhas) contagem.set(String(l.skill_id), Number(l.n))
    return contagem
  }

  troca(habilidadeId: Id, anexos: AnexoDaHabilidade[]) {
    this.banco.sql.transaction(() => {
      this.banco.sql.query('DELETE FROM skill_attachments WHERE skill_id = ?').run(habilidadeId)
      const insere = this.banco.sql.query(
        'INSERT INTO skill_attachments (skill_id, path, content) VALUES (?, ?, ?)',
      )
      for (const a of anexos) insere.run(habilidadeId, a.caminho, a.conteudo)
    })()
  }
}
