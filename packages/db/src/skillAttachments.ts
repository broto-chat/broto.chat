import type { Id, SkillAttachment } from '@broto/tipos'
import type { Db } from './index'

export const ATTACHMENT_MIGRATION = `
  CREATE TABLE habilidade_anexos (
    habilidade_id TEXT NOT NULL REFERENCES habilidades(id) ON DELETE CASCADE,
    caminho TEXT NOT NULL,
    conteudo TEXT NOT NULL,
    PRIMARY KEY (habilidade_id, caminho)
  );
`

export class AttachmentTable {
  constructor(private readonly banco: Db) {}

  list(skillId: Id): SkillAttachment[] {
    return (
      this.banco.sql
        .query('SELECT path, content FROM skill_attachments WHERE skill_id = ? ORDER BY path')
        .all(skillId) as { path: string; content: string }[]
    ).map((l) => ({ caminho: String(l.path), conteudo: String(l.content) }))
  }

  count(skillIds: Id[]): Map<Id, number> {
    const count = new Map<Id, number>()
    if (!skillIds.length) return count
    const lines = this.banco.sql
      .query(
        `SELECT skill_id, COUNT(*) AS n FROM skill_attachments WHERE skill_id IN (${skillIds.map(() => '?').join(', ')}) GROUP BY skill_id`,
      )
      .all(...skillIds) as { skill_id: string; n: number }[]
    for (const l of lines) count.set(String(l.skill_id), Number(l.n))
    return count
  }

  swap(skillId: Id, attachments: SkillAttachment[]) {
    this.banco.sql.transaction(() => {
      this.banco.sql.query('DELETE FROM skill_attachments WHERE skill_id = ?').run(skillId)
      const insert = this.banco.sql.query(
        'INSERT INTO skill_attachments (skill_id, path, content) VALUES (?, ?, ?)',
      )
      for (const a of attachments) insert.run(skillId, a.caminho, a.conteudo)
    })()
  }
}
