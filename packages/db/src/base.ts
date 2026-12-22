import { Database } from 'bun:sqlite'
import { chmodSync, existsSync } from 'node:fs'
import { hashDoGatilho, type Linha, s } from './linhas'
import { MIGRACOES } from './migracoes'

export class BaseBanco {
  readonly sql: Database

  constructor(caminho = ':memory:') {
    this.sql = new Database(caminho, { create: true, strict: true })
    this.sql.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
    this.migra()
    this.guardaTokensDeGatilho()
    if (caminho !== ':memory:' && !caminho.startsWith('file:')) {
      for (const sufixo of ['', '-wal', '-shm']) {
        if (existsSync(caminho + sufixo)) chmodSync(caminho + sufixo, 0o600)
      }
    }
  }

  private migra() {
    const versao = (this.sql.query('PRAGMA user_version').get() as { user_version: number }).user_version
    for (let i = versao; i < MIGRACOES.length; i++) {
      this.sql.transaction(() => {
        this.sql.exec(MIGRACOES[i] as string)
        this.sql.exec(`PRAGMA user_version = ${i + 1}`)
      })()
    }
  }

  private guardaTokensDeGatilho() {
    const velhos = this.todos('SELECT id, token FROM rotinas WHERE token IS NOT NULL')
    if (velhos.length === 0) return
    this.sql.transaction(() => {
      for (const l of velhos)
        this.roda(
          'UPDATE rotinas SET token_hash = ?, token = NULL WHERE id = ?',
          hashDoGatilho(s(l.token)),
          s(l.id),
        )
    })()
  }

  protected um(q: string, ...p: unknown[]) {
    return this.sql.query(q).get(...(p as never[])) as Linha | null
  }
  protected todos(q: string, ...p: unknown[]) {
    return this.sql.query(q).all(...(p as never[])) as Linha[]
  }
  protected roda(q: string, ...p: unknown[]) {
    return this.sql.query(q).run(...(p as never[]))
  }

  fecha() {
    this.sql.close()
  }

  static copiaDe(origem: string, destino: string) {
    if (!existsSync(origem)) throw new Error(`database not found: ${origem}`)
    const sql = new Database(origem, { readonly: true })
    try {
      sql.run(`VACUUM INTO '${destino.replaceAll("'", "''")}'`)
    } finally {
      sql.close()
    }
  }

  static defineEstadoNoArquivo(arquivo: string, chave: string, valor: unknown, em = Date.now()) {
    const sql = new Database(arquivo)
    try {
      sql.exec('PRAGMA busy_timeout = 5000')
      const tem = sql
        .query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'servidor_estado'")
        .get()
      if (!tem) return false
      sql
        .query(
          `INSERT INTO servidor_estado (chave, valor, atualizado_em) VALUES (?, ?, ?)
           ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em`,
        )
        .run(chave, JSON.stringify(valor), em)
      return true
    } finally {
      sql.close()
    }
  }
}
