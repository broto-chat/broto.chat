import type { Db } from '@broto/db'
import { AttachmentTable } from '@broto/db/skillAttachments'
import { type Skill, skillFolder } from '@broto/tipos'

const MAX_IN_TEXT = 20_000

export async function folderAttachments(
  db: Db,
  h: Pick<Skill, 'id' | 'nome'>,
  write: (path: string, data: Buffer) => Promise<void>,
): Promise<string> {
  const attachments = new AttachmentTable(db).list(h.id)
  if (!attachments.length) return ''
  const folder = skillFolder(h.nome)
  const names = attachments.map((a) => a.caminho).join(', ')
  try {
    for (const a of attachments) await write(`${folder}/${a.caminho}`, Buffer.from(a.conteudo, 'utf8'))
    return `\n\nThis skill's files are in your folder, at ${folder}/: ${names}. Where the steps cite one of these paths, use that folder.`
  } catch {
    const together = attachments.map((a) => `--- ${a.caminho}\n${a.conteudo}`).join('\n')
    return together.length <= MAX_IN_TEXT
      ? `\n\nThe files of this skill could not be put in your folder. They are:\n${together}`
      : `\n\nThis skill has files (${names}), but they could not be put in your folder right now.`
  }
}
