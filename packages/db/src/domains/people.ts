import {
  DEFAULT_PREFERENCES,
  DEFAULT_SETTINGS,
  type Id,
  type Invite,
  mayGiveBaseRole,
  type Person,
  type Preferences,
  type Role,
  randomSymbol,
  type Session,
  type Workspace,
  type WorkspaceLanguage,
} from '@broto/types'
import { BaseDatabase } from '../base'
import type { Db } from '../index'
import { json, type Line, n, newId, or, s, toWorkspace } from '../lines'
import { SERVER_OWNER_KEY } from '../serverOwnerMigration'

export class People extends BaseDatabase {
  createPerson(email: string, name: string, hashPassword: string): Person {
    const p = { id: newId(), email: email.trim().toLowerCase(), nome: name.trim(), criadoEm: Date.now() }
    this.sql.transaction(() => {
      const emptyServer = this.countPeople() === 0
      this.exec(
        'INSERT INTO people (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
        p.id,
        p.email,
        p.nome,
        hashPassword,
        p.criadoEm,
      )
      if (emptyServer)
        this.exec(
          'INSERT OR REPLACE INTO server_state (key, value, updated_at) VALUES (?, ?, ?)',
          SERVER_OWNER_KEY,
          JSON.stringify(p.id),
          p.criadoEm,
        )
    })()
    return this.toPerson({
      id: p.id,
      email: p.email,
      name: p.nome,
      created_at: p.criadoEm,
      language: 'pt-BR',
    })
  }

  personByEmail(email: string) {
    const l = this.um('SELECT * FROM people WHERE email = ?', email.trim().toLowerCase())
    return l
      ? {
          ...this.toPerson(l),
          senhaHash: s(l.password_hash),
          totp: or<string>(l.totp),
          totpUltimoPasso: or<number>(l.totp_last_step),
        }
      : null
  }

  serverOwnerId(): Id | null {
    const l = this.um('SELECT value FROM server_state WHERE key = ?', SERVER_OWNER_KEY)
    return l ? json<Id | null>(l.value, null) : null
  }

  hasServerOwner(workspaceId: Id): boolean {
    const owner = this.serverOwnerId()
    if (!owner) return false
    return Boolean(
      this.um(
        "SELECT 1 FROM members WHERE workspace_id = ? AND person_id = ? AND role = 'owner'",
        workspaceId,
        owner,
      ),
    )
  }

  oldestPerson(): Person | null {
    const l = this.um('SELECT * FROM people ORDER BY created_at ASC, id ASC LIMIT 1')
    return l ? this.toPerson(l) : null
  }

  credentials(id: Id) {
    const l = this.um('SELECT * FROM people WHERE id = ?', id)
    return l
      ? {
          ...this.toPerson(l),
          senhaHash: s(l.password_hash),
          totp: or<string>(l.totp),
          totpUltimoPasso: or<number>(l.totp_last_step),
        }
      : null
  }

  updatePerson(
    id: Id,
    d: {
      nome?: string
      foto?: string | null
      idioma?: WorkspaceLanguage
      senhaHash?: string
      totp?: string | null
    },
  ) {
    const sets: string[] = []
    const values: unknown[] = []
    const column: Record<string, string> = {
      nome: 'name',
      foto: 'photo',
      idioma: 'language',
      senhaHash: 'password_hash',
      totp: 'totp',
    }
    for (const [k, v] of Object.entries(d)) {
      if (v === undefined || !column[k]) continue
      sets.push(`${column[k]} = ?`)
      values.push(v)
    }
    if (d.totp !== undefined) sets.push('totp_last_step = NULL')
    if (sets.length) this.exec(`UPDATE people SET ${sets.join(', ')} WHERE id = ?`, ...values, id)
    return this.person(id)
  }

  spendTotpStep(id: Id, step: number): boolean {
    const r = this.exec(
      'UPDATE people SET totp_last_step = ? WHERE id = ? AND (totp_last_step IS NULL OR totp_last_step < ?)',
      step,
      id,
      step,
    )
    return r.changes > 0
  }

  person(id: Id): Person | null {
    const l = this.um('SELECT * FROM people WHERE id = ?', id)
    return l ? this.toPerson(l) : null
  }

  protected toPerson(l: Line): Person {
    return {
      id: s(l.id),
      email: s(l.email),
      nome: s(l.name),
      foto: or<string>(l.photo),
      idioma: (or<string>(l.language) ?? 'pt-BR') as WorkspaceLanguage,
      doisFatores: Boolean(l.totp),
      criadoEm: n(l.created_at),
    }
  }

  countPeople() {
    return n(this.um('SELECT count(*) AS c FROM people')?.c)
  }

  createSession(
    tokenHash: string,
    personId: Id,
    durationMs: number,
    type: 'browser' | 'token' = 'browser',
    name = '',
  ) {
    const now = Date.now()
    this.exec(
      'INSERT INTO sessions (token_hash, person_id, expires_at, created_at, type, name, used_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      tokenHash,
      personId,
      now + durationMs,
      now,
      type,
      name.slice(0, 120),
      now,
    )
  }

  sessionPerson(tokenHash: string, type: 'browser' | 'token' = 'browser'): Person | null {
    const now = Date.now()
    const l = this.um(
      `SELECT p.*, s.used_at AS s_usado FROM sessions s JOIN people p ON p.id = s.person_id
        WHERE s.token_hash = ? AND s.type = ? AND s.expires_at > ?`,
      tokenHash,
      type,
      now,
    )
    if (!l) return null
    if (n(l.s_usado) < now - 60_000)
      this.exec('UPDATE sessions SET used_at = ? WHERE token_hash = ?', now, tokenHash)
    return this.toPerson(l)
  }

  deleteSession(tokenHash: string) {
    this.exec('DELETE FROM sessions WHERE token_hash = ?', tokenHash)
  }

  sessionsOf(personId: Id, currentHash: string | null): Session[] {
    return this.all(
      'SELECT * FROM sessions WHERE person_id = ? AND expires_at > ? ORDER BY coalesce(used_at, created_at) DESC',
      personId,
      Date.now(),
    ).map((l) => ({
      id: s(l.token_hash).slice(0, 16),
      tipo: (s(l.type) || 'browser') as Session['tipo'],
      nome: s(l.name),
      criadoEm: n(l.created_at),
      usadoEm: l.used_at === null || l.used_at === undefined ? null : n(l.used_at),
      expiraEm: s(l.type) === 'token' ? null : n(l.expires_at),
      atual: s(l.token_hash) === currentHash,
    }))
  }

  closeSessionById(personId: Id, id: string) {
    const r = this.sql
      .query('DELETE FROM sessions WHERE person_id = ? AND substr(token_hash, 1, 16) = ?')
      .run(personId, id)
    return r.changes > 0
  }

  deleteTokens(personId: Id): number {
    return this.exec("DELETE FROM sessions WHERE person_id = ? AND type = 'token'", personId).changes
  }

  tokensAccount(personId: Id): number {
    return n(
      this.um(
        "SELECT count(*) AS c FROM sessions WHERE person_id = ? AND type = 'token' AND expires_at > ?",
        personId,
        Date.now(),
      )?.c,
    )
  }

  closeOtherSessions(personId: Id, keepHash: string | null) {
    this.exec(
      "DELETE FROM sessions WHERE person_id = ? AND type = 'browser' AND token_hash != ?",
      personId,
      keepHash ?? '',
    )
  }

  createInvite(d: Pick<Invite, 'workspaceId' | 'email' | 'cargo' | 'criadoPor'>): Invite {
    const c: Invite = {
      ...d,
      email: d.email.trim().toLowerCase(),
      id: newId(),
      token: Buffer.from(crypto.getRandomValues(new Uint8Array(18))).toString('base64url'),
      criadoEm: Date.now(),
      aceitoEm: null,
    }
    this.exec(
      'INSERT INTO invites VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      c.id,
      c.workspaceId,
      c.email,
      c.cargo,
      c.token,
      c.criadoPor,
      c.criadoEm,
      null,
    )
    return c
  }

  protected toInvite(l: Line): Invite {
    return {
      id: s(l.id),
      workspaceId: s(l.workspace_id),
      email: s(l.email),
      cargo: s(l.role) as Role,
      token: s(l.token),
      criadoPor: or(l.created_by),
      criadoEm: n(l.created_at),
      aceitoEm: l.accepted_at === null || l.accepted_at === undefined ? null : n(l.accepted_at),
    }
  }

  invites(workspaceId: Id): Invite[] {
    return this.all(
      'SELECT * FROM invites WHERE workspace_id = ? AND accepted_at IS NULL ORDER BY created_at DESC',
      workspaceId,
    ).map((l) => this.toInvite(l))
  }

  inviteByToken(token: string): Invite | null {
    const l = this.um('SELECT * FROM invites WHERE token = ? AND accepted_at IS NULL', token)
    return l ? this.toInvite(l) : null
  }

  acceptInvite(this: Db, token: string, personId: Id) {
    const c = this.inviteByToken(token)
    if (!c) return null
    const author = c.criadoPor ? this.role(c.workspaceId, c.criadoPor) : null
    const cargo: Role = mayGiveBaseRole(author, c.cargo) ? c.cargo : 'member'
    this.addMember(c.workspaceId, personId, cargo)
    this.exec('UPDATE invites SET accepted_at = ? WHERE id = ?', Date.now(), c.id)
    return { ...c, cargo }
  }

  deleteInvite(workspaceId: Id, id: Id) {
    this.exec('DELETE FROM invites WHERE workspace_id = ? AND id = ?', workspaceId, id)
  }

  preferences(workspaceId: Id, personId: Id): Preferences {
    const l = this.um(
      'SELECT data FROM preferences WHERE workspace_id = ? AND person_id = ?',
      workspaceId,
      personId,
    )
    const d = json<Partial<Preferences>>(l?.data, {})
    return {
      notificacoes: {
        ...DEFAULT_PREFERENCES.notificacoes,
        ...d.notificacoes,
        tipos: { ...DEFAULT_PREFERENCES.notificacoes.tipos, ...d.notificacoes?.tipos },
      },
      conversas: { ...DEFAULT_PREFERENCES.conversas, ...d.conversas },
    }
  }

  setPreferences(workspaceId: Id, personId: Id, p: Preferences) {
    this.exec(
      `INSERT INTO preferences VALUES (?, ?, ?)
        ON CONFLICT (workspace_id, person_id) DO UPDATE SET data = excluded.data`,
      workspaceId,
      personId,
      JSON.stringify(p),
    )
    return p
  }

  whoWantsNotice(this: Db, workspaceId: Id, type: keyof Preferences['notificacoes']['tipos']) {
    return this.members(workspaceId).filter((m) => {
      const p = this.preferences(workspaceId, m.id)
      return p.notificacoes.email && p.notificacoes.tipos[type]
    })
  }

  createWorkspace(name: string, ownerId: Id): Workspace {
    const w: Workspace = {
      id: newId(),
      nome: name.trim(),
      criadoEm: Date.now(),
      ajustes: { ...DEFAULT_SETTINGS, simbolo: randomSymbol() },
    }
    this.sql.transaction(() => {
      this.exec(
        'INSERT INTO workspaces VALUES (?, ?, ?, ?)',
        w.id,
        w.nome,
        JSON.stringify(w.ajustes),
        w.criadoEm,
      )
      this.exec(
        'INSERT INTO members (workspace_id, person_id, role, created_at) VALUES (?, ?, ?, ?)',
        w.id,
        ownerId,
        'owner',
        w.criadoEm,
      )
    })()
    return w
  }

  workspace(id: Id): Workspace | null {
    const l = this.um('SELECT * FROM workspaces WHERE id = ?', id)
    return l ? toWorkspace(l) : null
  }
}
