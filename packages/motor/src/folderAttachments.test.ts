import { afterAll, describe, expect, test } from 'bun:test'
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { AttachmentTable } from '@broto/db/skillAttachments'
import { temporaryFolder } from '@broto/tipos/temporary'
import { folderAttachments } from './folderAttachments'
import { tool } from './tools'

const folder = temporaryFolder('broto-anexos-')
afterAll(() => rmSync(folder, { recursive: true, force: true }))

function prepare() {
  const db = new Db()
  const p = db.createPerson('a@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const agent = db.createAgent(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: {},
    responsavelId: p.id,
  })
  const h = db.createSkill({
    workspaceId: w.id,
    nome: 'deploy',
    titulo: 'Deploy',
    descricao: '',
    instrucao: 'Rode scripts/sobe.sh.',
  })
  return { db, agente: agent, h }
}

describe("attachments in the agent's folder", () => {
  test('using the skill puts the files in .habilidades/<name>/ and says where', async () => {
    const { db, agente, h } = prepare()
    new AttachmentTable(db).swap(h.id, [{ caminho: 'scripts/sobe.sh', conteudo: 'echo sobe' }])
    const ctx = {
      db,
      agente: db.agent(agente.id) as never,
      execucao: {} as never,
      pasta: folder,
      avisa: () => {},
      partes: [],
      enfileira: () => {},
    }
    const r = String(
      await (tool('usar_habilidade') as NonNullable<ReturnType<typeof tool>>).executa(ctx, {
        nome: 'deploy',
      }),
    )
    expect(r).toContain('Rode scripts/sobe.sh.')
    expect(r).toContain('.habilidades/deploy/: scripts/sobe.sh')
    expect(readFileSync(join(folder, '.habilidades/deploy/scripts/sobe.sh'), 'utf8')).toBe('echo sobe')
  })

  test('with no way to write, the file text comes in the reply', async () => {
    const { db, h } = prepare()
    new AttachmentTable(db).swap(h.id, [{ caminho: 'a.md', conteudo: 'conteúdo do anexo' }])
    const r = await folderAttachments(db, h, async () => {
      throw new Error('máquina desligada')
    })
    expect(r).toContain('--- a.md\nconteúdo do anexo')
  })

  test('deleting the skill deletes the attachments', () => {
    const { db, h } = prepare()
    const t = new AttachmentTable(db)
    t.swap(h.id, [{ caminho: 'a.md', conteudo: 'x' }])
    expect(t.count([h.id]).get(h.id)).toBe(1)
    db.deleteSkill(h.id)
    expect(t.list(h.id)).toEqual([])
  })
})
