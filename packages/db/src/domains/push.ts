import { createHash } from 'node:crypto'
import type { Id, Role, RunState, Watcher } from '@broto/types'
import { BaseDatabase } from '../base'
import { n, or, s, toWatcher } from '../lines'

const deviceId = (endpoint: string) => createHash('sha256').update(endpoint).digest('hex').slice(0, 16)

const WITH_SESSION = `EXISTS (SELECT 1 FROM sessions s WHERE s.token_hash = push_subscriptions.session_hash
  AND s.person_id = push_subscriptions.person_id AND s.expires_at > ?)`

export class Push extends BaseDatabase {
  savePush(
    personId: Id,
    i: { endpoint: string; p256dh: string; auth: string; nome?: string; sessionHash?: string | null },
  ) {
    this.exec(
      `INSERT INTO push_subscriptions (endpoint, person_id, p256dh, auth, name, created_at, session_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET person_id = excluded.person_id, p256dh = excluded.p256dh, auth = excluded.auth,
         session_hash = excluded.session_hash,
         name = CASE WHEN excluded.name <> '' THEN excluded.name ELSE push_subscriptions.name END`,
      i.endpoint,
      personId,
      i.p256dh,
      i.auth,
      i.nome ?? '',
      Date.now(),
      i.sessionHash ?? null,
    )
  }

  renewPush(personId: Id, endpoint: string, sessionHash: string) {
    this.exec(
      'UPDATE push_subscriptions SET session_hash = ? WHERE endpoint = ? AND person_id = ?',
      sessionHash,
      endpoint,
      personId,
    )
  }

  pushDevices(personId: Id): { id: string; nome: string; app: boolean; criadoEm: number }[] {
    return this.all(
      `SELECT endpoint, name, created_at FROM push_subscriptions
        WHERE person_id = ? AND ${WITH_SESSION} ORDER BY created_at`,
      personId,
      Date.now(),
    ).map((l) => ({
      id: deviceId(s(l.endpoint)),
      nome: s(l.name),
      app: s(l.endpoint).startsWith('expo:'),
      criadoEm: n(l.created_at),
    }))
  }

  deletePushById(id: string, personId: Id): boolean {
    const l = this.all('SELECT endpoint FROM push_subscriptions WHERE person_id = ?', personId).find(
      (x) => deviceId(s(x.endpoint)) === id,
    )
    if (!l) return false
    this.exec('DELETE FROM push_subscriptions WHERE endpoint = ? AND person_id = ?', s(l.endpoint), personId)
    return true
  }

  pushOf(personId: Id): { endpoint: string; p256dh: string; auth: string }[] {
    return this.all(
      `SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE person_id = ? AND ${WITH_SESSION}`,
      personId,
      Date.now(),
    ).map((l) => ({
      endpoint: s(l.endpoint),
      p256dh: s(l.p256dh),
      auth: s(l.auth),
    }))
  }

  deletePush(endpoint: string, personId?: Id) {
    if (personId)
      this.exec('DELETE FROM push_subscriptions WHERE endpoint = ? AND person_id = ?', endpoint, personId)
    else this.exec('DELETE FROM push_subscriptions WHERE endpoint = ?', endpoint)
  }

  seenNotes(personId: Id): string[] {
    return this.all('SELECT version FROM seen_release_notes WHERE person_id = ?', personId).map((r) =>
      s(r.version),
    )
  }

  seenNoteMark(personId: Id, version: string, inIn = Date.now()) {
    this.exec(
      'INSERT INTO seen_release_notes (person_id, version, seen_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
      personId,
      version,
      inIn,
    )
  }

  working(): number {
    return n(this.um("SELECT count(*) AS n FROM runs WHERE state IN ('running', 'queued')")?.n)
  }

  runsSince(workspaceId: Id, since: number) {
    return this.all(
      'SELECT agent_id, person_id, state, input_tokens, output_tokens FROM runs WHERE workspace_id = ? AND created_at >= ?',
      workspaceId,
      since,
    ).map((l) => ({
      agenteId: s(l.agent_id),
      pessoaId: or<Id>(l.person_id),
      estado: s(l.state) as RunState,
      tokensEntrada: n(l.input_tokens),
      tokensSaida: n(l.output_tokens),
    }))
  }

  addMember(workspaceId: Id, personId: Id, role: Role) {
    this.exec(
      'INSERT OR IGNORE INTO members (workspace_id, person_id, role, created_at) VALUES (?, ?, ?, ?)',
      workspaceId,
      personId,
      role,
      Date.now(),
    )
    this.exec(
      'DELETE FROM departed_members WHERE workspace_id = ? AND email = (SELECT lower(email) FROM people WHERE id = ?)',
      workspaceId,
      personId,
    )
  }

  departed(workspaceId: Id, email: string): boolean {
    return !!this.um(
      'SELECT 1 FROM departed_members WHERE workspace_id = ? AND email = ?',
      workspaceId,
      email.trim().toLowerCase(),
    )
  }

  changeRole(workspaceId: Id, personId: Id, role: Role) {
    this.exec(
      'UPDATE members SET role = ? WHERE workspace_id = ? AND person_id = ?',
      role,
      workspaceId,
      personId,
    )
  }

  removeMember(workspaceId: Id, personId: Id) {
    this.sql.transaction(() => {
      this.exec(
        `INSERT OR REPLACE INTO departed_members (workspace_id, email, departed_at)
          SELECT m.workspace_id, lower(p.email), ? FROM members m JOIN people p ON p.id = m.person_id
          WHERE m.workspace_id = ? AND m.person_id = ?`,
        Date.now(),
        workspaceId,
        personId,
      )
      this.exec(
        `DELETE FROM invites WHERE workspace_id = ? AND accepted_at IS NULL
          AND lower(email) = (SELECT lower(email) FROM people WHERE id = ?)`,
        workspaceId,
        personId,
      )
      this.stopAutomations(workspaceId, personId)
      this.exec('DELETE FROM members WHERE workspace_id = ? AND person_id = ?', workspaceId, personId)
    })()
  }

  private stopAutomations(workspaceId: Id, personId: Id) {
    const now = Date.now()
    const theirDirect = `SELECT c.id FROM conversations c JOIN participants p ON p.conversation_id = c.id
      WHERE c.workspace_id = ? AND c.type = 'direct' AND p.type = 'person' AND p.ref_id = ?`
    this.exec(
      `UPDATE routines SET active = 0, token = NULL, token_hash = NULL, token_by = NULL, stopped_at = ?,
         conversation_id = CASE WHEN conversation_id IN (${theirDirect}) THEN NULL ELSE conversation_id END
       WHERE workspace_id = ? AND NOT (schedule = 'once' AND active = 0)
         AND (coalesce(limited_to, (SELECT owner_id FROM agents WHERE agents.id = routines.agent_id)) = ?
           OR token_by = ? OR conversation_id IN (${theirDirect}))`,
      now,
      workspaceId,
      personId,
      workspaceId,
      personId,
      personId,
      workspaceId,
      personId,
    )
    this.exec(
      `UPDATE watchers SET state = 'canceled', token_hash = NULL, stopped_at = ?
       WHERE workspace_id = ? AND state = 'active'
         AND coalesce(person_id, (SELECT owner_id FROM agents WHERE agents.id = watchers.agent_id)) = ?`,
      now,
      workspaceId,
      personId,
    )
  }

  stopRoutine(id: Id) {
    this.exec(
      `UPDATE routines SET active = 0, token = NULL, token_hash = NULL, token_by = NULL, stopped_at = ?,
         conversation_id = CASE WHEN conversation_id IN (
           SELECT c.id FROM conversations c JOIN participants p ON p.conversation_id = c.id
           WHERE c.type = 'direct' AND p.type = 'person' AND NOT EXISTS
             (SELECT 1 FROM members m WHERE m.workspace_id = c.workspace_id AND m.person_id = p.ref_id)
         ) THEN NULL ELSE conversation_id END
       WHERE id = ?`,
      Date.now(),
      id,
    )
  }

  stopWatcher(id: Id) {
    this.exec(
      "UPDATE watchers SET state = 'canceled', token_hash = NULL, stopped_at = ? WHERE id = ?",
      Date.now(),
      id,
    )
  }

  departedWork(): { events: Id[]; runs: Id[] } {
    const gone = (table: string) =>
      `person_id IS NOT NULL AND NOT EXISTS
         (SELECT 1 FROM members m WHERE m.workspace_id = ${table}.workspace_id AND m.person_id = ${table}.person_id)`
    return {
      events: this.all(
        `SELECT id FROM inbound_events WHERE state = 'pending' AND ${gone('inbound_events')}`,
      ).map((l) => s(l.id)),
      runs: this.all(
        `SELECT id FROM runs WHERE state IN ('queued', 'running', 'waiting') AND ${gone('runs')}`,
      ).map((l) => s(l.id)),
    }
  }

  processesToEnd(): Watcher[] {
    return this.all(
      `SELECT * FROM watchers WHERE type = 'process' AND state = 'canceled' AND stopped_at IS NOT NULL
         AND json_extract(target, '$.ended') IS NULL`,
    ).map(toWatcher)
  }

  stoppedWatchers(workspaceId: Id, now: number): Watcher[] {
    return this.all(
      `SELECT * FROM watchers WHERE workspace_id = ? AND state = 'canceled' AND stopped_at IS NOT NULL
         AND expires_at > ? AND json_extract(target, '$.dismissed') IS NULL ORDER BY stopped_at DESC`,
      workspaceId,
      now,
    ).map(toWatcher)
  }

  resumeWatcher(
    id: Id,
    d: Pick<Watcher, 'pessoaId' | 'conversaId' | 'threadId' | 'proximaEm'> & { tokenHash: string | null },
  ) {
    this.exec(
      `UPDATE watchers SET state = 'active', stopped_at = NULL, person_id = ?, conversation_id = ?,
         thread_id = ?, next_at = ?, token_hash = ? WHERE id = ?`,
      d.pessoaId,
      d.conversaId,
      d.threadId,
      d.proximaEm,
      d.tokenHash,
      id,
    )
  }

  setTokenScim(workspaceId: Id, hash: string | null) {
    if (!hash) {
      this.exec('DELETE FROM scim_tokens WHERE workspace_id = ?', workspaceId)
      return
    }
    this.exec(
      'INSERT OR REPLACE INTO scim_tokens (workspace_id, hash, created_at) VALUES (?, ?, ?)',
      workspaceId,
      hash,
      Date.now(),
    )
  }

  tokenScim(workspaceId: Id): { hash: string; criadoEm: number; usadoEm: number | null } | null {
    const l = this.um('SELECT * FROM scim_tokens WHERE workspace_id = ?', workspaceId)
    return l ? { hash: s(l.hash), criadoEm: n(l.created_at), usadoEm: or<number>(l.used_at) } : null
  }

  usedTokenScim(workspaceId: Id) {
    this.exec('UPDATE scim_tokens SET used_at = ? WHERE workspace_id = ?', Date.now(), workspaceId)
  }

  deletePerson(id: Id) {
    this.sql.transaction(() => {
      this.exec('DELETE FROM card_actions WHERE person_id = ?', id)
      this.exec('DELETE FROM cards WHERE person_id = ?', id)
      this.exec('DELETE FROM recordings WHERE person_id = ?', id)
      this.exec('UPDATE conversation_scope SET person_id = NULL WHERE person_id = ?', id)
      this.exec('DELETE FROM people WHERE id = ?', id)
    })()
  }

  deleteWorkspace(id: Id) {
    this.exec('DELETE FROM workspaces WHERE id = ?', id)
  }
}
