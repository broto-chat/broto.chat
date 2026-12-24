import type { AiAccount, Id, Integration } from '@broto/tipos'
import { BaseBanco } from '../base'
import type { Banco } from '../index'
import { n, novoId, paraContaIa, paraIntegracao, s } from '../linhas'

export class Integracoes extends BaseBanco {
  criaIntegracao(
    d: Pick<Integration, 'workspaceId' | 'nome' | 'descricao' | 'canais' | 'prefixo' | 'criadoPor'>,
    tokenHash: string,
  ): Integration {
    const id = novoId()
    this.roda(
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
    return this.integracao(id) as Integration
  }

  integracao(id: Id): Integration | null {
    const l = this.um('SELECT * FROM integrations WHERE id = ?', id)
    return l ? paraIntegracao(l) : null
  }

  integracoes(workspaceId: Id): Integration[] {
    return this.todos(
      'SELECT * FROM integrations WHERE workspace_id = ? AND revoked_at IS NULL ORDER BY created_at',
      workspaceId,
    ).map(paraIntegracao)
  }

  integracaoDoToken(tokenHash: string): Integration | null {
    const l = this.um('SELECT * FROM integrations WHERE token_hash = ? AND revoked_at IS NULL', tokenHash)
    return l ? paraIntegracao(l) : null
  }

  atualizaIntegracao(
    id: Id,
    d: Partial<Pick<Integration, 'nome' | 'descricao' | 'canais'>>,
  ): Integration | null {
    const c = this.integracao(id)
    if (!c) return null
    const x = { ...c, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)) }
    this.roda(
      'UPDATE integrations SET name = ?, description = ?, channels = ? WHERE id = ?',
      x.nome,
      x.descricao,
      JSON.stringify(x.canais),
      id,
    )
    return this.integracao(id)
  }

  usouIntegracao(id: Id) {
    this.roda('UPDATE integrations SET used_at = ? WHERE id = ?', Date.now(), id)
  }

  revogaIntegracao(id: Id) {
    this.roda('UPDATE integrations SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', Date.now(), id)
  }

  contasIa(workspaceId: Id): AiAccount[] {
    return this.todos(
      'SELECT * FROM ai_accounts WHERE workspace_id = ? AND removed_at IS NULL ORDER BY sort_order, created_at',
      workspaceId,
    ).map(paraContaIa)
  }

  atualizaContaIa(
    this: Banco,
    id: Id,
    d: Partial<Pick<AiAccount, 'apelido' | 'email' | 'plano' | 'estado' | 'limiteAte' | 'motivo'>>,
  ): AiAccount | null {
    const c = this.contaIa(id)
    if (!c) return null
    const x = { ...c, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)) }
    const motivo =
      d.motivo !== undefined
        ? d.motivo
        : x.estado === 'active' || x.estado === 'disabled'
          ? null
          : (c.motivo ?? null)
    this.roda(
      'UPDATE ai_accounts SET nickname = ?, email = ?, plan = ?, state = ?, limit_until = ?, reason = ?, updated_at = ? WHERE id = ?',
      x.apelido,
      x.email,
      x.plano,
      x.estado,
      x.limiteAte,
      motivo,
      Date.now(),
      id,
    )
    return this.contaIa(id)
  }

  trocaCredencialContaIa(this: Banco, id: Id, ultimos4: string): AiAccount | null {
    this.roda(
      "UPDATE ai_accounts SET last4 = ?, state = 'active', limit_until = NULL, reason = NULL, updated_at = ? WHERE id = ?",
      ultimos4,
      Date.now(),
      id,
    )
    return this.contaIa(id)
  }

  reordenaContasIa(workspaceId: Id, ids: Id[]): boolean {
    const atuais = this.contasIa(workspaceId).map((c) => c.id)
    if (
      ids.length !== atuais.length ||
      new Set(ids).size !== ids.length ||
      !ids.every((i) => atuais.includes(i))
    )
      return false
    ids.forEach((id, i) => {
      this.roda('UPDATE ai_accounts SET sort_order = ?, updated_at = ? WHERE id = ?', i, Date.now(), id)
    })
    return true
  }

  removeContaIa(id: Id) {
    this.roda('UPDATE ai_accounts SET removed_at = ? WHERE id = ?', Date.now(), id)
  }

  restauraContaIa(this: Banco, id: Id): AiAccount | null {
    const c = this.contaIa(id)
    if (!c) return null
    const ordem = n(
      this.um(
        'SELECT COALESCE(MAX(sort_order), -1) + 1 AS o FROM ai_accounts WHERE workspace_id = ? AND removed_at IS NULL',
        c.workspaceId,
      )?.o ?? 0,
    )
    this.roda(
      'UPDATE ai_accounts SET removed_at = NULL, sort_order = ?, updated_at = ? WHERE id = ?',
      ordem,
      Date.now(),
      id,
    )
    return this.contaIa(id)
  }

  purgaContasIaRemovidas(antesDe: number): AiAccount[] {
    const velhas = this.todos(
      'SELECT * FROM ai_accounts WHERE removed_at IS NOT NULL AND removed_at < ?',
      antesDe,
    ).map(paraContaIa)
    for (const c of velhas) this.roda('DELETE FROM ai_accounts WHERE id = ?', c.id)
    return velhas
  }

  guardaSegredo(workspaceId: Id, nome: string, valorCifrado: string) {
    this.roda(
      'INSERT INTO secrets VALUES (?, ?, ?, ?) ON CONFLICT (workspace_id, name) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      workspaceId,
      nome,
      valorCifrado,
      Date.now(),
    )
  }

  segredo(workspaceId: Id, nome: string): string | null {
    const l = this.um('SELECT value FROM secrets WHERE workspace_id = ? AND name = ?', workspaceId, nome)
    return l ? s(l.value) : null
  }

  nomesDeSegredos(workspaceId: Id): string[] {
    return this.todos('SELECT name FROM secrets WHERE workspace_id = ?', workspaceId).map((l) => s(l.name))
  }

  apagaSegredo(workspaceId: Id, nome: string) {
    this.roda('DELETE FROM secrets WHERE workspace_id = ? AND name = ?', workspaceId, nome)
  }
}
