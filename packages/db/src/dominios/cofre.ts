import type { AiAccount, Id, VaultItem } from '@broto/tipos'
import { BaseBanco } from '../base'
import { n, novoId, paraContaIa, paraItemCofre, s } from '../linhas'

export class Cofre extends BaseBanco {
  criaItemCofre(
    d: Pick<
      VaultItem,
      'workspaceId' | 'tipo' | 'nome' | 'site' | 'usuario' | 'descricao' | 'agentes' | 'criadoPor'
    > &
      Partial<Pick<VaultItem, 'expiraEm'>>,
    valorCifrado: string,
  ): VaultItem {
    const id = novoId()
    const agora = Date.now()
    this.roda(
      `INSERT INTO vault (id, workspace_id, type, name, site, username, description, value, agents, created_by, created_at,
        updated_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.tipo,
      d.nome.trim(),
      d.site,
      d.usuario,
      d.descricao,
      valorCifrado,
      d.agentes ? JSON.stringify(d.agentes) : null,
      d.criadoPor,
      agora,
      agora,
      d.expiraEm ?? null,
    )
    return this.itemCofre(id) as VaultItem
  }

  itemCofre(id: Id): VaultItem | null {
    const l = this.um('SELECT * FROM vault WHERE id = ?', id)
    return l ? paraItemCofre(l) : null
  }

  itemCofrePorNome(workspaceId: Id, nome: string): VaultItem | null {
    const l = this.um(
      'SELECT * FROM vault WHERE workspace_id = ? AND lower(name) = lower(?)',
      workspaceId,
      nome,
    )
    return l ? paraItemCofre(l) : null
  }

  cofre(workspaceId: Id): VaultItem[] {
    return this.todos('SELECT * FROM vault WHERE workspace_id = ? ORDER BY type, name', workspaceId).map(
      paraItemCofre,
    )
  }

  valorCofre(id: Id): string | null {
    const l = this.um('SELECT value FROM vault WHERE id = ?', id)
    return l ? s(l.value) : null
  }

  atualizaItemCofre(
    id: Id,
    d: Partial<Pick<VaultItem, 'nome' | 'site' | 'usuario' | 'descricao' | 'agentes' | 'expiraEm'>> & {
      valorCifrado?: string
    },
  ): VaultItem | null {
    const it = this.itemCofre(id)
    if (!it) return null
    const x = { ...it, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)) }
    this.roda(
      'UPDATE vault SET name = ?, site = ?, username = ?, description = ?, agents = ?, updated_at = ? WHERE id = ?',
      x.nome,
      x.site,
      x.usuario,
      x.descricao,
      x.agentes ? JSON.stringify(x.agentes) : null,
      Date.now(),
      id,
    )
    if (d.valorCifrado) this.roda('UPDATE vault SET value = ? WHERE id = ?', d.valorCifrado, id)
    if (d.expiraEm !== undefined) this.roda('UPDATE vault SET expires_at = ? WHERE id = ?', d.expiraEm, id)
    return this.itemCofre(id)
  }

  marcaUsoCofre(id: Id) {
    this.roda('UPDATE vault SET used_at = ? WHERE id = ?', Date.now(), id)
  }

  apagaItemCofre(id: Id) {
    this.roda('DELETE FROM vault WHERE id = ?', id)
  }

  criaContaIa(
    d: Pick<
      AiAccount,
      'workspaceId' | 'provedor' | 'apelido' | 'email' | 'plano' | 'ultimos4' | 'criadoPor'
    > &
      Partial<Pick<AiAccount, 'id' | 'runtime' | 'enderecoBase' | 'modelo'>>,
  ): AiAccount {
    const id = d.id ?? novoId()
    const agora = Date.now()
    const ordem = n(
      this.um(
        'SELECT COALESCE(MAX(sort_order), -1) + 1 AS o FROM ai_accounts WHERE workspace_id = ? AND removed_at IS NULL',
        d.workspaceId,
      )?.o ?? 0,
    )
    this.roda(
      `INSERT INTO ai_accounts (id, workspace_id, provider, nickname, email, plan, sort_order, last4, created_by, created_at, updated_at, runtime, base_url, model)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.provedor,
      d.apelido.trim(),
      d.email,
      d.plano,
      ordem,
      d.ultimos4,
      d.criadoPor,
      agora,
      agora,
      d.runtime ?? '',
      d.enderecoBase ?? '',
      d.modelo ?? '',
    )
    return this.contaIa(id) as AiAccount
  }

  contaIa(id: Id): AiAccount | null {
    const l = this.um('SELECT * FROM ai_accounts WHERE id = ?', id)
    return l ? paraContaIa(l) : null
  }
}
