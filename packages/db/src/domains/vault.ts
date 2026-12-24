import type { AiAccount, Id, VaultItem } from '@broto/tipos'
import { BaseDatabase } from '../base'
import { n, newId, s, toAiAccount, toVaultItem } from '../lines'

export class Vault extends BaseDatabase {
  createVaultItem(
    d: Pick<
      VaultItem,
      'workspaceId' | 'tipo' | 'nome' | 'site' | 'usuario' | 'descricao' | 'agentes' | 'criadoPor'
    > &
      Partial<Pick<VaultItem, 'expiraEm'>>,
    encryptedValue: string,
  ): VaultItem {
    const id = newId()
    const now = Date.now()
    this.exec(
      `INSERT INTO vault (id, workspace_id, type, name, site, username, description, value, agents, created_by, created_at,
        updated_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.tipo,
      d.nome.trim(),
      d.site,
      d.usuario,
      d.descricao,
      encryptedValue,
      d.agentes ? JSON.stringify(d.agentes) : null,
      d.criadoPor,
      now,
      now,
      d.expiraEm ?? null,
    )
    return this.vaultItem(id) as VaultItem
  }

  vaultItem(id: Id): VaultItem | null {
    const l = this.um('SELECT * FROM vault WHERE id = ?', id)
    return l ? toVaultItem(l) : null
  }

  vaultItemByName(workspaceId: Id, name: string): VaultItem | null {
    const l = this.um(
      'SELECT * FROM vault WHERE workspace_id = ? AND lower(name) = lower(?)',
      workspaceId,
      name,
    )
    return l ? toVaultItem(l) : null
  }

  vault(workspaceId: Id): VaultItem[] {
    return this.all('SELECT * FROM vault WHERE workspace_id = ? ORDER BY type, name', workspaceId).map(
      toVaultItem,
    )
  }

  vaultValue(id: Id): string | null {
    const l = this.um('SELECT value FROM vault WHERE id = ?', id)
    return l ? s(l.value) : null
  }

  updateVaultItem(
    id: Id,
    d: Partial<Pick<VaultItem, 'nome' | 'site' | 'usuario' | 'descricao' | 'agentes' | 'expiraEm'>> & {
      valorCifrado?: string
    },
  ): VaultItem | null {
    const it = this.vaultItem(id)
    if (!it) return null
    const x = { ...it, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)) }
    this.exec(
      'UPDATE vault SET name = ?, site = ?, username = ?, description = ?, agents = ?, updated_at = ? WHERE id = ?',
      x.nome,
      x.site,
      x.usuario,
      x.descricao,
      x.agentes ? JSON.stringify(x.agentes) : null,
      Date.now(),
      id,
    )
    if (d.valorCifrado) this.exec('UPDATE vault SET value = ? WHERE id = ?', d.valorCifrado, id)
    if (d.expiraEm !== undefined) this.exec('UPDATE vault SET expires_at = ? WHERE id = ?', d.expiraEm, id)
    return this.vaultItem(id)
  }

  vaultUsageMark(id: Id) {
    this.exec('UPDATE vault SET used_at = ? WHERE id = ?', Date.now(), id)
  }

  deleteVaultItem(id: Id) {
    this.exec('DELETE FROM vault WHERE id = ?', id)
  }

  createAiAccount(
    d: Pick<
      AiAccount,
      'workspaceId' | 'provedor' | 'apelido' | 'email' | 'plano' | 'ultimos4' | 'criadoPor'
    > &
      Partial<Pick<AiAccount, 'id' | 'runtime' | 'enderecoBase' | 'modelo'>>,
  ): AiAccount {
    const id = d.id ?? newId()
    const now = Date.now()
    const order = n(
      this.um(
        'SELECT COALESCE(MAX(sort_order), -1) + 1 AS o FROM ai_accounts WHERE workspace_id = ? AND removed_at IS NULL',
        d.workspaceId,
      )?.o ?? 0,
    )
    this.exec(
      `INSERT INTO ai_accounts (id, workspace_id, provider, nickname, email, plan, sort_order, last4, created_by, created_at, updated_at, runtime, base_url, model)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.provedor,
      d.apelido.trim(),
      d.email,
      d.plano,
      order,
      d.ultimos4,
      d.criadoPor,
      now,
      now,
      d.runtime ?? '',
      d.enderecoBase ?? '',
      d.modelo ?? '',
    )
    return this.aiAccount(id) as AiAccount
  }

  aiAccount(id: Id): AiAccount | null {
    const l = this.um('SELECT * FROM ai_accounts WHERE id = ?', id)
    return l ? toAiAccount(l) : null
  }
}
