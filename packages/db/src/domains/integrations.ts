import type { AccountWindow, AccountWindowKind, AiAccount, Id, Integration } from '@broto/types'
import { BaseDatabase } from '../base'
import type { Db } from '../index'
import { n, newId, s, toAiAccount, toIntegration } from '../lines'

export class Integrations extends BaseDatabase {
  createIntegration(
    d: Pick<Integration, 'workspaceId' | 'nome' | 'descricao' | 'canais' | 'prefixo' | 'criadoPor'>,
    tokenHash: string,
  ): Integration {
    const id = newId()
    this.exec(
      `INSERT INTO integrations (id, workspace_id, name, description, channels, token_hash, prefix, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.nome,
      d.descricao,
      JSON.stringify(d.canais),
      tokenHash,
      d.prefixo,
      d.criadoPor,
      Date.now(),
    )
    return this.integration(id) as Integration
  }

  integration(id: Id): Integration | null {
    const l = this.um('SELECT * FROM integrations WHERE id = ?', id)
    return l ? toIntegration(l) : null
  }

  integrations(workspaceId: Id): Integration[] {
    return this.all(
      'SELECT * FROM integrations WHERE workspace_id = ? AND revoked_at IS NULL ORDER BY created_at',
      workspaceId,
    ).map(toIntegration)
  }

  tokenIntegration(tokenHash: string): Integration | null {
    const l = this.um('SELECT * FROM integrations WHERE token_hash = ? AND revoked_at IS NULL', tokenHash)
    return l ? toIntegration(l) : null
  }

  updateIntegration(
    id: Id,
    d: Partial<Pick<Integration, 'nome' | 'descricao' | 'canais'>>,
  ): Integration | null {
    const c = this.integration(id)
    if (!c) return null
    const x = { ...c, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)) }
    this.exec(
      'UPDATE integrations SET name = ?, description = ?, channels = ? WHERE id = ?',
      x.nome,
      x.descricao,
      JSON.stringify(x.canais),
      id,
    )
    return this.integration(id)
  }

  usedIntegration(id: Id) {
    this.exec('UPDATE integrations SET used_at = ? WHERE id = ?', Date.now(), id)
  }

  revokeIntegration(id: Id) {
    this.exec('UPDATE integrations SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', Date.now(), id)
  }

  aiAccounts(workspaceId: Id): AiAccount[] {
    return this.all(
      'SELECT * FROM ai_accounts WHERE workspace_id = ? AND removed_at IS NULL ORDER BY sort_order, created_at',
      workspaceId,
    ).map(toAiAccount)
  }

  updateAiAccount(
    this: Db,
    id: Id,
    d: Partial<Pick<AiAccount, 'apelido' | 'email' | 'plano' | 'estado' | 'limiteAte' | 'motivo'>>,
  ): AiAccount | null {
    const c = this.aiAccount(id)
    if (!c) return null
    const x = { ...c, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)) }
    const reason =
      d.motivo !== undefined
        ? d.motivo
        : x.estado === 'active' || x.estado === 'disabled'
          ? null
          : (c.motivo ?? null)
    this.exec(
      'UPDATE ai_accounts SET nickname = ?, email = ?, plan = ?, state = ?, limit_until = ?, reason = ?, updated_at = ? WHERE id = ?',
      x.apelido,
      x.email,
      x.plano,
      x.estado,
      x.limiteAte,
      reason,
      Date.now(),
      id,
    )
    return this.aiAccount(id)
  }

  swapAiAccountCredential(this: Db, id: Id, last4: string): AiAccount | null {
    this.exec(
      "UPDATE ai_accounts SET last4 = ?, state = 'active', limit_until = NULL, reason = NULL, updated_at = ? WHERE id = ?",
      last4,
      Date.now(),
      id,
    )
    return this.aiAccount(id)
  }

  reorderAiAccounts(workspaceId: Id, ids: Id[]): boolean {
    const current = this.aiAccounts(workspaceId).map((c) => c.id)
    if (
      ids.length !== current.length ||
      new Set(ids).size !== ids.length ||
      !ids.every((i) => current.includes(i))
    )
      return false
    ids.forEach((id, i) => {
      this.exec('UPDATE ai_accounts SET sort_order = ?, updated_at = ? WHERE id = ?', i, Date.now(), id)
    })
    return true
  }

  saveAiAccountWindows(accountId: Id, windows: AccountWindow[]) {
    for (const w of windows)
      this.exec(
        'INSERT INTO ai_account_windows (account_id, kind, percent, resets_at, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (account_id, kind) DO UPDATE SET percent = excluded.percent, resets_at = excluded.resets_at, updated_at = excluded.updated_at',
        accountId,
        w.tipo,
        w.percentual,
        w.voltaEm,
        Date.now(),
      )
  }

  aiAccountWindows(accountId: Id): AccountWindow[] {
    return this.all(
      'SELECT kind, percent, resets_at FROM ai_account_windows WHERE account_id = ?',
      accountId,
    ).map((l) => ({
      tipo: s(l.kind) as AccountWindowKind,
      percentual: n(l.percent),
      voltaEm: l.resets_at == null ? null : n(l.resets_at),
    }))
  }

  removeAiAccount(id: Id) {
    this.exec('UPDATE ai_accounts SET removed_at = ? WHERE id = ?', Date.now(), id)
  }

  restoreAiAccount(this: Db, id: Id): AiAccount | null {
    const c = this.aiAccount(id)
    if (!c) return null
    const order = n(
      this.um(
        'SELECT COALESCE(MAX(sort_order), -1) + 1 AS o FROM ai_accounts WHERE workspace_id = ? AND removed_at IS NULL',
        c.workspaceId,
      )?.o ?? 0,
    )
    this.exec(
      'UPDATE ai_accounts SET removed_at = NULL, sort_order = ?, updated_at = ? WHERE id = ?',
      order,
      Date.now(),
      id,
    )
    return this.aiAccount(id)
  }

  purgeRemovedAiAccounts(beforeOf: number): AiAccount[] {
    const old = this.all(
      'SELECT * FROM ai_accounts WHERE removed_at IS NOT NULL AND removed_at < ?',
      beforeOf,
    ).map(toAiAccount)
    for (const c of old) this.exec('DELETE FROM ai_accounts WHERE id = ?', c.id)
    return old
  }

  saveSecret(workspaceId: Id, name: string, encryptedValue: string) {
    this.exec(
      'INSERT INTO secrets VALUES (?, ?, ?, ?) ON CONFLICT (workspace_id, name) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      workspaceId,
      name,
      encryptedValue,
      Date.now(),
    )
  }

  secret(workspaceId: Id, name: string): string | null {
    const l = this.um('SELECT value FROM secrets WHERE workspace_id = ? AND name = ?', workspaceId, name)
    return l ? s(l.value) : null
  }

  secretNames(workspaceId: Id): string[] {
    return this.all('SELECT name FROM secrets WHERE workspace_id = ?', workspaceId).map((l) => s(l.name))
  }

  deleteSecret(workspaceId: Id, name: string) {
    this.exec('DELETE FROM secrets WHERE workspace_id = ? AND name = ?', workspaceId, name)
  }
}
