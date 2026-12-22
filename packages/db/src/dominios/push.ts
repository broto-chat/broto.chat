import { createHash } from 'node:crypto'
import type { Cargo, EstadoExecucao, Id } from '@broto/tipos'
import { BaseBanco } from '../base'
import { n, ou, s } from '../linhas'

const idDoAparelho = (endpoint: string) => createHash('sha256').update(endpoint).digest('hex').slice(0, 16)

export class Push extends BaseBanco {
  guardaPush(pessoaId: Id, i: { endpoint: string; p256dh: string; auth: string; nome?: string }) {
    this.roda(
      `INSERT INTO push_subscriptions (endpoint, person_id, p256dh, auth, name, created_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET person_id = excluded.person_id, p256dh = excluded.p256dh, auth = excluded.auth,
         name = CASE WHEN excluded.name <> '' THEN excluded.name ELSE push_subscriptions.name END`,
      i.endpoint,
      pessoaId,
      i.p256dh,
      i.auth,
      i.nome ?? '',
      Date.now(),
    )
  }

  aparelhosPush(pessoaId: Id): { id: string; nome: string; app: boolean; criadoEm: number }[] {
    return this.todos(
      'SELECT endpoint, name, created_at FROM push_subscriptions WHERE person_id = ? ORDER BY created_at',
      pessoaId,
    ).map((l) => ({
      id: idDoAparelho(s(l.endpoint)),
      nome: s(l.name),
      app: s(l.endpoint).startsWith('expo:'),
      criadoEm: n(l.created_at),
    }))
  }

  apagaPushPorId(id: string, pessoaId: Id): boolean {
    const l = this.todos('SELECT endpoint FROM push_subscriptions WHERE person_id = ?', pessoaId).find(
      (x) => idDoAparelho(s(x.endpoint)) === id,
    )
    if (!l) return false
    this.roda('DELETE FROM push_subscriptions WHERE endpoint = ? AND person_id = ?', s(l.endpoint), pessoaId)
    return true
  }

  pushDe(pessoaId: Id): { endpoint: string; p256dh: string; auth: string }[] {
    return this.todos(
      'SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE person_id = ?',
      pessoaId,
    ).map((l) => ({
      endpoint: s(l.endpoint),
      p256dh: s(l.p256dh),
      auth: s(l.auth),
    }))
  }

  apagaPush(endpoint: string, pessoaId?: Id) {
    if (pessoaId)
      this.roda('DELETE FROM push_subscriptions WHERE endpoint = ? AND person_id = ?', endpoint, pessoaId)
    else this.roda('DELETE FROM push_subscriptions WHERE endpoint = ?', endpoint)
  }

  notasVistas(pessoaId: Id): string[] {
    return this.todos('SELECT version FROM seen_release_notes WHERE person_id = ?', pessoaId).map((r) =>
      s(r.version),
    )
  }

  marcaNotaVista(pessoaId: Id, versao: string, em = Date.now()) {
    this.roda(
      'INSERT INTO seen_release_notes (person_id, version, seen_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
      pessoaId,
      versao,
      em,
    )
  }

  trabalhando(): number {
    return n(this.um("SELECT count(*) AS n FROM runs WHERE state IN ('rodando', 'na_fila')")?.n)
  }

  execucoesDesde(workspaceId: Id, desde: number) {
    return this.todos(
      'SELECT agent_id, person_id, state, input_tokens, output_tokens FROM runs WHERE workspace_id = ? AND created_at >= ?',
      workspaceId,
      desde,
    ).map((l) => ({
      agenteId: s(l.agent_id),
      pessoaId: ou<Id>(l.person_id),
      estado: s(l.state) as EstadoExecucao,
      tokensEntrada: n(l.input_tokens),
      tokensSaida: n(l.output_tokens),
    }))
  }

  adicionaMembro(workspaceId: Id, pessoaId: Id, cargo: Cargo) {
    this.roda(
      'INSERT OR IGNORE INTO members (workspace_id, person_id, role, created_at) VALUES (?, ?, ?, ?)',
      workspaceId,
      pessoaId,
      cargo,
      Date.now(),
    )
  }

  mudaCargo(workspaceId: Id, pessoaId: Id, cargo: Cargo) {
    this.roda(
      'UPDATE members SET role = ? WHERE workspace_id = ? AND person_id = ?',
      cargo,
      workspaceId,
      pessoaId,
    )
  }

  removeMembro(workspaceId: Id, pessoaId: Id) {
    this.roda('DELETE FROM members WHERE workspace_id = ? AND person_id = ?', workspaceId, pessoaId)
  }

  defineTokenScim(workspaceId: Id, hash: string | null) {
    if (!hash) {
      this.roda('DELETE FROM scim_tokens WHERE workspace_id = ?', workspaceId)
      return
    }
    this.roda(
      'INSERT OR REPLACE INTO scim_tokens (workspace_id, hash, created_at) VALUES (?, ?, ?)',
      workspaceId,
      hash,
      Date.now(),
    )
  }

  tokenScim(workspaceId: Id): { hash: string; criadoEm: number; usadoEm: number | null } | null {
    const l = this.um('SELECT * FROM scim_tokens WHERE workspace_id = ?', workspaceId)
    return l ? { hash: s(l.hash), criadoEm: n(l.created_at), usadoEm: ou<number>(l.used_at) } : null
  }

  usouTokenScim(workspaceId: Id) {
    this.roda('UPDATE scim_tokens SET used_at = ? WHERE workspace_id = ?', Date.now(), workspaceId)
  }

  apagaPessoa(id: Id) {
    this.sql.transaction(() => {
      this.roda('DELETE FROM card_actions WHERE person_id = ?', id)
      this.roda('DELETE FROM cards WHERE person_id = ?', id)
      this.roda('DELETE FROM recordings WHERE person_id = ?', id)
      this.roda('UPDATE conversation_scope SET person_id = NULL WHERE person_id = ?', id)
      this.roda('DELETE FROM people WHERE id = ?', id)
    })()
  }

  apagaWorkspace(id: Id) {
    this.roda('DELETE FROM workspaces WHERE id = ?', id)
  }
}
