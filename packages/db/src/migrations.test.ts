import { Database } from 'bun:sqlite'
import { expect, setDefaultTimeout, test } from 'bun:test'
import { copyFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { englishValue, type ValueField } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import mapa from '../english-names.json'
import { Db } from './index'
import { MIGRATIONS } from './migrations'
import { ENGLISH_NAME_MIGRATION } from './nameMigration'

// these run every migration, several on a file: past the 5 s default on a loaded runner
setDefaultTimeout(30_000)

const NAME_INDEX = MIGRATIONS.indexOf(ENGLISH_NAME_MIGRATION)
const newTable = (t: string) => (mapa.tables as Record<string, string>)[t] as string
const newColumn = (t: string, c: string) =>
  ((mapa.columnsByTable as Record<string, Record<string, string>>)[t]?.[c] ??
    (mapa.columns as Record<string, string>)[c]) as string

// Made-up sample data (never real data). It goes into the database at schema version 1 and
// must survive every later migration.
const TABLES = ['pessoas', 'workspaces', 'membros', 'agentes', 'conversas', 'mensagens']

const seed = (sql: Database) => {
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

const portrait = (sql: Database, inEnglish = false) =>
  Object.fromEntries(
    TABLES.map((t) => [t, sql.query(`SELECT * FROM ${inEnglish ? newTable(t) : t} ORDER BY 1, 2`).all()]),
  ) as Record<string, Record<string, unknown>[]>

// Every column that existed in version 1 keeps its value after upgrading.
const check = (before: ReturnType<typeof portrait>, after: ReturnType<typeof portrait>) => {
  for (const t of TABLES) {
    expect(after[t]?.length).toBe(before[t]?.length)
    before[t]?.forEach((line, i) => {
      for (const [column, value] of Object.entries(line)) {
        // The rename migration changes only the main agent's name; nothing else changes.
        if (t === 'agentes' && column === 'nome') continue
        if (t === 'conversas' && column === 'nome' && line.tipo === 'dm') continue
        const fresh = after[t]?.[i]?.[newColumn(t, column)]
        expect([
          value,
          englishValue(`${newTable(t)}.${newColumn(t, column)}` as ValueField, value),
        ]).toContain(fresh)
      }
    })
  }
}

const version1NewDatabase = (path: string) => {
  const sql = new Database(path, { create: true, strict: true })
  sql.exec('PRAGMA foreign_keys = ON')
  sql.exec(MIGRATIONS[0] as string)
  sql.exec('PRAGMA user_version = 1')
  seed(sql)
  return sql
}

test('goes from version 1 to the latest without losing data, one migration at a time', () => {
  const sql = new Database(':memory:', { strict: true })
  sql.exec('PRAGMA foreign_keys = ON')
  sql.exec(MIGRATIONS[0] as string)
  seed(sql)
  const before = portrait(sql)
  for (let i = 1; i < MIGRATIONS.length; i++) {
    sql.exec(MIGRATIONS[i] as string)
    // counts match at every step, to find which migration broke
    for (const t of TABLES) {
      const name = i >= NAME_INDEX ? newTable(t) : t
      const n = (sql.query(`SELECT COUNT(*) AS n FROM ${name}`).get() as { n: number }).n
      expect(n, `table ${t} after migration ${i + 1}`).toBe(before[t]?.length as number)
    }
  }
  check(before, portrait(sql, true))
  expect(sql.query('PRAGMA foreign_key_check').all()).toEqual([])
  expect((sql.query('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check).toBe(
    'ok',
  )
})

test('Banco opens an old file, migrates to the latest version and the data is still there', () => {
  const dir = temporaryFolder('broto-mig-')
  try {
    const path = join(dir, 'antigo.db')
    const old = version1NewDatabase(path)
    const before = portrait(old)
    old.close()

    const b = new Db(path)
    const version = (b.sql.query('PRAGMA user_version').get() as { user_version: number }).user_version
    expect(version).toBe(MIGRATIONS.length)
    check(before, portrait(b.sql, true))
    expect(b.personByEmail('ANA@exemplo.com')?.nome).toBe('Ana')
    expect(b.workspacesOf('p2')).toHaveLength(2)
    b.close()

    // opening again reapplies nothing
    const ofNew = new Db(path)
    expect((ofNew.sql.query('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(
      MIGRATIONS.length,
    )
    check(before, portrait(ofNew.sql, true))
    ofNew.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('rollback: the copy made before migrating restores the database as it was, with no loss', () => {
  // Migrations only move forward. Rolling back means restoring the copy the procedure says to
  // make before upgrading (docs/migracoes.md).
  const dir = temporaryFolder('broto-volta-')
  try {
    const path = join(dir, 'broto.db')
    const copy = join(dir, 'broto.antes.db')
    const old = version1NewDatabase(path)
    const before = portrait(old)
    old.exec(`VACUUM INTO '${copy}'`)
    old.close()

    const b = new Db(path)
    b.sql.exec("UPDATE messages SET text = 'editada depois de subir' WHERE id = 'm1'")
    b.close()

    // restore the copy over the migrated database
    copyFileSync(copy, path)
    const rollback = new Database(path, { strict: true })
    expect((rollback.query('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(1)
    expect(portrait(rollback)).toEqual(before)
    rollback.close()

    // and the restored copy upgrades again normally
    const other = new Db(path)
    check(before, portrait(other.sql, true))
    other.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// the appearance migrations (#917), found by content: a new migration at the end does not change their index
const APPEARANCE = MIGRATIONS.findIndex((m) => m.includes("json_extract(b.dados, '$.chapeu')"))
const HATS = MIGRATIONS.findIndex((m) => m.includes("WHERE chapeu NOT IN ('nenhum', 'natal', 'bruxa')"))

test('per-person appearance moves to the owner agents and leaves the prefs (#917)', () => {
  const sql = new Database(':memory:')
  sql.exec('PRAGMA foreign_keys = ON')
  seed0(sql)
  sql.exec(`
    INSERT INTO broto_prefs (pessoa_id, dados, atualizado_em) VALUES
      ('p1', '{"tamanho":"grande","chapeu":"cartola","chapeuCor":"azul","rosto":"feliz","cor":"#aabbcc"}', 1),
      ('p2', '{"chapeu":"automatico","rosto":"padrao","cor":"padrao"}', 1);
  `)
  sql.exec(MIGRATIONS[APPEARANCE] as string)
  const a1 = sql.query('SELECT chapeu, chapeu_cor, expressao, cor_livre FROM agentes WHERE id = ?').get('a1')
  expect(a1).toEqual({ chapeu: 'cartola', chapeu_cor: 'azul', expressao: 'heureux', cor_livre: '#aabbcc' })
  // p2 does not own w1 and only had the default in w2: a2 does not change
  const a2 = sql.query('SELECT chapeu, chapeu_cor, expressao, cor_livre FROM agentes WHERE id = ?').get('a2')
  expect(a2).toEqual({ chapeu: 'nenhum', chapeu_cor: 'natural', expressao: 'neutre', cor_livre: null })
  const data = sql.query('SELECT dados FROM broto_prefs WHERE pessoa_id = ?').get('p1') as { dados: string }
  expect(JSON.parse(data.dados)).toEqual({ tamanho: 'grande' })
})

test('a face outside the mascot ids does not migrate and the agent stays neutral (#917)', () => {
  const sql = new Database(':memory:')
  sql.exec('PRAGMA foreign_keys = ON')
  seed0(sql)
  sql.exec(`INSERT INTO broto_prefs (pessoa_id, dados, atualizado_em) VALUES ('p1', '{"rosto":"xyz"}', 1);`)
  sql.exec(MIGRATIONS[APPEARANCE] as string)
  const a1 = sql.query('SELECT expressao FROM agentes WHERE id = ?').get('a1')
  expect(a1).toEqual({ expressao: 'neutre' })
})

test('a hat the app does not offer goes back to none and the hat color to natural (#917)', () => {
  const sql = new Database(':memory:')
  sql.exec('PRAGMA foreign_keys = ON')
  seed0(sql)
  sql.exec(
    `INSERT INTO broto_prefs (pessoa_id, dados, atualizado_em) VALUES ('p1', '{"chapeu":"cartola","chapeuCor":"azul"}', 1);`,
  )
  sql.exec(MIGRATIONS[APPEARANCE] as string)
  sql.exec(`UPDATE agentes SET chapeu = 'festa', chapeu_cor = 'rosa' WHERE id = 'a2'`)
  const before = sql.query('SELECT chapeu FROM agentes WHERE id = ?').get('a1')
  expect(before).toEqual({ chapeu: 'cartola' })
  sql.exec(MIGRATIONS[HATS] as string)
  for (const id of ['a1', 'a2']) {
    expect(sql.query('SELECT chapeu, chapeu_cor FROM agentes WHERE id = ?').get(id)).toEqual({
      chapeu: 'nenhum',
      chapeu_cor: 'natural',
    })
  }
  sql.exec(`UPDATE agentes SET chapeu = 'bruxa', chapeu_cor = 'verde' WHERE id = 'a1'`)
  sql.exec(MIGRATIONS[HATS] as string)
  expect(sql.query('SELECT chapeu, chapeu_cor FROM agentes WHERE id = ?').get('a1')).toEqual({
    chapeu: 'bruxa',
    chapeu_cor: 'verde',
  })
})

test('the Broto follows the mascot: broto_prefs, free color and hat color go away, and the agents stay', () => {
  const sql = new Database(':memory:')
  sql.exec('PRAGMA foreign_keys = ON')
  seed0(sql)
  for (let i = HATS; i < NAME_INDEX; i++) sql.exec(MIGRATIONS[i] as string)
  const table = sql
    .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'broto_prefs'")
    .get()
  expect(table).toBeNull()
  const columns = (sql.query('PRAGMA table_info(agentes)').all() as { name: string }[]).map((c) => c.name)
  expect(columns).not.toContain('cor_livre')
  expect(columns).not.toContain('chapeu_cor')
  expect(columns).toContain('chapeu')
  expect(sql.query('SELECT count(*) AS n FROM agentes').get()).toEqual({ n: 2 })
})

function seed0(sql: Database) {
  // schema up to the migration before the appearance one (fourth from the end), with the same sample data
  for (let i = 0; i < APPEARANCE; i++) sql.exec(MIGRATIONS[i] as string)
  seed(sql)
}
