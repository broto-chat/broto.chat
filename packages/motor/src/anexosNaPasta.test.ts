import { afterAll, describe, expect, test } from 'bun:test'
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { TabelaAnexos } from '@broto/db/anexosDaHabilidade'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { anexosNaPasta } from './anexosNaPasta'
import { ferramenta } from './ferramentas'

const pasta = pastaTemporaria('broto-anexos-')
afterAll(() => rmSync(pasta, { recursive: true, force: true }))

function prepara() {
  const db = new Banco()
  const p = db.criaPessoa('a@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const agente = db.criaAgente(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: {},
    responsavelId: p.id,
  })
  const h = db.criaHabilidade({
    workspaceId: w.id,
    nome: 'deploy',
    titulo: 'Deploy',
    descricao: '',
    instrucao: 'Rode scripts/sobe.sh.',
  })
  return { db, agente, h }
}

describe("attachments in the agent's folder", () => {
  test('using the skill puts the files in .habilidades/<name>/ and says where', async () => {
    const { db, agente, h } = prepara()
    new TabelaAnexos(db).troca(h.id, [{ caminho: 'scripts/sobe.sh', conteudo: 'echo sobe' }])
    const ctx = {
      db,
      agente: db.agente(agente.id) as never,
      execucao: {} as never,
      pasta,
      avisa: () => {},
      partes: [],
      enfileira: () => {},
    }
    const r = String(
      await (ferramenta('usar_habilidade') as NonNullable<ReturnType<typeof ferramenta>>).executa(ctx, {
        nome: 'deploy',
      }),
    )
    expect(r).toContain('Rode scripts/sobe.sh.')
    expect(r).toContain('.habilidades/deploy/: scripts/sobe.sh')
    expect(readFileSync(join(pasta, '.habilidades/deploy/scripts/sobe.sh'), 'utf8')).toBe('echo sobe')
  })

  test('with no way to write, the file text comes in the reply', async () => {
    const { db, h } = prepara()
    new TabelaAnexos(db).troca(h.id, [{ caminho: 'a.md', conteudo: 'conteúdo do anexo' }])
    const r = await anexosNaPasta(db, h, async () => {
      throw new Error('máquina desligada')
    })
    expect(r).toContain('--- a.md\nconteúdo do anexo')
  })

  test('deleting the skill deletes the attachments', () => {
    const { db, h } = prepara()
    const t = new TabelaAnexos(db)
    t.troca(h.id, [{ caminho: 'a.md', conteudo: 'x' }])
    expect(t.quantos([h.id]).get(h.id)).toBe(1)
    db.apagaHabilidade(h.id)
    expect(t.lista(h.id)).toEqual([])
  })
})
