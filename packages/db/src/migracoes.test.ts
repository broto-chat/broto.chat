import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'
import { copyFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { type CampoDeValor, valorEmIngles } from '@broto/tipos'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import mapa from '../nomes-em-ingles.json'
import { Banco } from './index'
import { MIGRACAO_NOMES_EM_INGLES } from './migracaoNomes'
import { MIGRACOES } from './migracoes'

const INDICE_NOMES = MIGRACOES.indexOf(MIGRACAO_NOMES_EM_INGLES)
const tabelaNova = (t: string) => (mapa.tables as Record<string, string>)[t] as string
const colunaNova = (t: string, c: string) =>
  ((mapa.columnsByTable as Record<string, Record<string, string>>)[t]?.[c] ??
    (mapa.columns as Record<string, string>)[c]) as string

// Made-up sample data (never real data). It goes into the database at schema version 1 and
// must survive every later migration.
const TABELAS = ['pessoas', 'workspaces', 'membros', 'agentes', 'conversas', 'mensagens']

const semeia = (sql: Database) => {
  sql.exec(`
    INSERT INTO pessoas (id, email, nome, senha_hash, criado_em) VALUES
      ('p1', 'ana@exemplo.com', 'Ana', 'h1', 1000), ('p2', 'beto@exemplo.com', 'Beto', 'h2', 1001);
    INSERT INTO workspaces (id, nome, criado_em) VALUES ('w1', 'Estúdio', 1000), ('w2', 'Oficina', 1002);
    INSERT INTO membros (workspace_id, pessoa_id, cargo, criado_em) VALUES
      ('w1', 'p1', 'dono', 1000), ('w1', 'p2', 'membro', 1001), ('w2', 'p2', 'dono', 1002);
    INSERT INTO agentes (id, workspace_id, nome, funcao, provedor, modelo, estado_desde, criado_em) VALUES
      ('a1', 'w1', 'Lia', 'escrita', 'demo', 'demo', 1000, 1000), ('a2', 'w2', 'Tutu', 'dados', 'demo', 'demo', 1002, 1002);
    INSERT INTO conversas (id, workspace_id, tipo, nome, agente_id, criado_em) VALUES
      ('c1', 'w1', 'dm', 'Lia', 'a1', 1000), ('c2', 'w2', 'canal', 'geral', NULL, 1002);
    INSERT INTO mensagens (id, conversa_id, autor_tipo, autor_id, texto, criado_em) VALUES
      ('m1', 'c1', 'pessoa', 'p1', 'oi', 1003), ('m2', 'c1', 'agente', 'a1', 'olá, Ana', 1004),
      ('m3', 'c2', 'pessoa', 'p2', 'bom dia', 1005);
  `)
}

const retrato = (sql: Database, emIngles = false) =>
  Object.fromEntries(
    TABELAS.map((t) => [t, sql.query(`SELECT * FROM ${emIngles ? tabelaNova(t) : t} ORDER BY 1, 2`).all()]),
  ) as Record<string, Record<string, unknown>[]>

// Every column that existed in version 1 keeps its value after upgrading.
const confere = (antes: ReturnType<typeof retrato>, depois: ReturnType<typeof retrato>) => {
  for (const t of TABELAS) {
    expect(depois[t]?.length).toBe(antes[t]?.length)
    antes[t]?.forEach((linha, i) => {
      for (const [col, valor] of Object.entries(linha)) {
        // The rename migration changes only the main agent's name; nothing else changes.
        if (t === 'agentes' && col === 'nome') continue
        if (t === 'conversas' && col === 'nome' && linha.tipo === 'dm') continue
        const novo = depois[t]?.[i]?.[colunaNova(t, col)]
        expect([
          valor,
          valorEmIngles(`${tabelaNova(t)}.${colunaNova(t, col)}` as CampoDeValor, valor),
        ]).toContain(novo)
      }
    })
  }
}

const novoBancoNaVersao1 = (caminho: string) => {
  const sql = new Database(caminho, { create: true, strict: true })
  sql.exec('PRAGMA foreign_keys = ON')
  sql.exec(MIGRACOES[0] as string)
  sql.exec('PRAGMA user_version = 1')
  semeia(sql)
  return sql
}

test('goes from version 1 to the latest without losing data, one migration at a time', () => {
  const sql = new Database(':memory:', { strict: true })
  sql.exec('PRAGMA foreign_keys = ON')
  sql.exec(MIGRACOES[0] as string)
  semeia(sql)
  const antes = retrato(sql)
  for (let i = 1; i < MIGRACOES.length; i++) {
    sql.exec(MIGRACOES[i] as string)
    // counts match at every step, to find which migration broke
    for (const t of TABELAS) {
      const nome = i >= INDICE_NOMES ? tabelaNova(t) : t
      const n = (sql.query(`SELECT COUNT(*) AS n FROM ${nome}`).get() as { n: number }).n
      expect(n, `table ${t} after migration ${i + 1}`).toBe(antes[t]?.length as number)
    }
  }
  confere(antes, retrato(sql, true))
  expect(sql.query('PRAGMA foreign_key_check').all()).toEqual([])
  expect((sql.query('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check).toBe(
    'ok',
  )
})

test('Banco opens an old file, migrates to the latest version and the data is still there', () => {
  const dir = pastaTemporaria('broto-mig-')
  try {
    const caminho = join(dir, 'antigo.db')
    const velho = novoBancoNaVersao1(caminho)
    const antes = retrato(velho)
    velho.close()

    const b = new Banco(caminho)
    const versao = (b.sql.query('PRAGMA user_version').get() as { user_version: number }).user_version
    expect(versao).toBe(MIGRACOES.length)
    confere(antes, retrato(b.sql, true))
    expect(b.pessoaPorEmail('ANA@exemplo.com')?.nome).toBe('Ana')
    expect(b.workspacesDe('p2')).toHaveLength(2)
    b.fecha()

    // opening again reapplies nothing
    const de_novo = new Banco(caminho)
    expect((de_novo.sql.query('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(
      MIGRACOES.length,
    )
    confere(antes, retrato(de_novo.sql, true))
    de_novo.fecha()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('rollback: the copy made before migrating restores the database as it was, with no loss', () => {
  // Migrations only move forward. Rolling back means restoring the copy the procedure says to
  // make before upgrading (docs/migracoes.md).
  const dir = pastaTemporaria('broto-volta-')
  try {
    const caminho = join(dir, 'broto.db')
    const copia = join(dir, 'broto.antes.db')
    const velho = novoBancoNaVersao1(caminho)
    const antes = retrato(velho)
    velho.exec(`VACUUM INTO '${copia}'`)
    velho.close()

    const b = new Banco(caminho)
    b.sql.exec("UPDATE messages SET text = 'editada depois de subir' WHERE id = 'm1'")
    b.fecha()

    // restore the copy over the migrated database
    copyFileSync(copia, caminho)
    const volta = new Database(caminho, { strict: true })
    expect((volta.query('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(1)
    expect(retrato(volta)).toEqual(antes)
    volta.close()

    // and the restored copy upgrades again normally
    const outra = new Banco(caminho)
    confere(antes, retrato(outra.sql, true))
    outra.fecha()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// the appearance migrations (#917), found by content: a new migration at the end does not change their index
const APARENCIA = MIGRACOES.findIndex((m) => m.includes("json_extract(b.dados, '$.chapeu')"))
const CHAPEUS = MIGRACOES.findIndex((m) => m.includes("WHERE chapeu NOT IN ('nenhum', 'natal', 'bruxa')"))

test('per-person appearance moves to the owner agents and leaves the prefs (#917)', () => {
  const sql = new Database(':memory:')
  sql.exec('PRAGMA foreign_keys = ON')
  semeia0(sql)
  sql.exec(`
    INSERT INTO broto_prefs (pessoa_id, dados, atualizado_em) VALUES
      ('p1', '{"tamanho":"grande","chapeu":"cartola","chapeuCor":"azul","rosto":"feliz","cor":"#aabbcc"}', 1),
      ('p2', '{"chapeu":"automatico","rosto":"padrao","cor":"padrao"}', 1);
  `)
  sql.exec(MIGRACOES[APARENCIA] as string)
  const a1 = sql.query('SELECT chapeu, chapeu_cor, expressao, cor_livre FROM agentes WHERE id = ?').get('a1')
  expect(a1).toEqual({ chapeu: 'cartola', chapeu_cor: 'azul', expressao: 'heureux', cor_livre: '#aabbcc' })
  // p2 does not own w1 and only had the default in w2: a2 does not change
  const a2 = sql.query('SELECT chapeu, chapeu_cor, expressao, cor_livre FROM agentes WHERE id = ?').get('a2')
  expect(a2).toEqual({ chapeu: 'nenhum', chapeu_cor: 'natural', expressao: 'neutre', cor_livre: null })
  const dados = sql.query('SELECT dados FROM broto_prefs WHERE pessoa_id = ?').get('p1') as { dados: string }
  expect(JSON.parse(dados.dados)).toEqual({ tamanho: 'grande' })
})

test('a face outside the mascot ids does not migrate and the agent stays neutral (#917)', () => {
  const sql = new Database(':memory:')
  sql.exec('PRAGMA foreign_keys = ON')
  semeia0(sql)
  sql.exec(`INSERT INTO broto_prefs (pessoa_id, dados, atualizado_em) VALUES ('p1', '{"rosto":"xyz"}', 1);`)
  sql.exec(MIGRACOES[APARENCIA] as string)
  const a1 = sql.query('SELECT expressao FROM agentes WHERE id = ?').get('a1')
  expect(a1).toEqual({ expressao: 'neutre' })
})

test('a hat the app does not offer goes back to none and the hat color to natural (#917)', () => {
  const sql = new Database(':memory:')
  sql.exec('PRAGMA foreign_keys = ON')
  semeia0(sql)
  sql.exec(
    `INSERT INTO broto_prefs (pessoa_id, dados, atualizado_em) VALUES ('p1', '{"chapeu":"cartola","chapeuCor":"azul"}', 1);`,
  )
  sql.exec(MIGRACOES[APARENCIA] as string)
  sql.exec(`UPDATE agentes SET chapeu = 'festa', chapeu_cor = 'rosa' WHERE id = 'a2'`)
  const antes = sql.query('SELECT chapeu FROM agentes WHERE id = ?').get('a1')
  expect(antes).toEqual({ chapeu: 'cartola' })
  sql.exec(MIGRACOES[CHAPEUS] as string)
  for (const id of ['a1', 'a2']) {
    expect(sql.query('SELECT chapeu, chapeu_cor FROM agentes WHERE id = ?').get(id)).toEqual({
      chapeu: 'nenhum',
      chapeu_cor: 'natural',
    })
  }
  sql.exec(`UPDATE agentes SET chapeu = 'bruxa', chapeu_cor = 'verde' WHERE id = 'a1'`)
  sql.exec(MIGRACOES[CHAPEUS] as string)
  expect(sql.query('SELECT chapeu, chapeu_cor FROM agentes WHERE id = ?').get('a1')).toEqual({
    chapeu: 'bruxa',
    chapeu_cor: 'verde',
  })
})

test('the Broto follows the mascot: broto_prefs, free color and hat color go away, and the agents stay', () => {
  const sql = new Database(':memory:')
  sql.exec('PRAGMA foreign_keys = ON')
  semeia0(sql)
  for (let i = CHAPEUS; i < INDICE_NOMES; i++) sql.exec(MIGRACOES[i] as string)
  const tabela = sql
    .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'broto_prefs'")
    .get()
  expect(tabela).toBeNull()
  const colunas = (sql.query('PRAGMA table_info(agentes)').all() as { name: string }[]).map((c) => c.name)
  expect(colunas).not.toContain('cor_livre')
  expect(colunas).not.toContain('chapeu_cor')
  expect(colunas).toContain('chapeu')
  expect(sql.query('SELECT count(*) AS n FROM agentes').get()).toEqual({ n: 2 })
})

function semeia0(sql: Database) {
  // schema up to the migration before the appearance one (fourth from the end), with the same sample data
  for (let i = 0; i < APARENCIA; i++) sql.exec(MIGRACOES[i] as string)
  semeia(sql)
}
