import {
  DEFAULT_PREFERENCES,
  DEFAULT_SETTINGS,
  type Id,
  type Invite,
  type Person,
  type Preferences,
  type Role,
  randomSymbol,
  type Session,
  type Workspace,
  type WorkspaceLanguage,
} from '@broto/tipos'
import { BaseBanco } from '../base'
import type { Banco } from '../index'
import { json, type Linha, n, novoId, ou, paraWorkspace, s } from '../linhas'

export class Pessoas extends BaseBanco {
  criaPessoa(email: string, nome: string, senhaHash: string): Person {
    const p = { id: novoId(), email: email.trim().toLowerCase(), nome: nome.trim(), criadoEm: Date.now() }
    this.roda(
      'INSERT INTO people (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
      p.id,
      p.email,
      p.nome,
      senhaHash,
      p.criadoEm,
    )
    return this.paraPessoa({
      id: p.id,
      email: p.email,
      name: p.nome,
      created_at: p.criadoEm,
      language: 'pt-BR',
    })
  }

  pessoaPorEmail(email: string) {
    const l = this.um('SELECT * FROM people WHERE email = ?', email.trim().toLowerCase())
    return l
      ? {
          ...this.paraPessoa(l),
          senhaHash: s(l.password_hash),
          totp: ou<string>(l.totp),
          totpUltimoPasso: ou<number>(l.totp_last_step),
        }
      : null
  }

  pessoaMaisAntiga(): Person | null {
    const l = this.um('SELECT * FROM people ORDER BY created_at ASC, id ASC LIMIT 1')
    return l ? this.paraPessoa(l) : null
  }

  credenciais(id: Id) {
    const l = this.um('SELECT * FROM people WHERE id = ?', id)
    return l
      ? {
          ...this.paraPessoa(l),
          senhaHash: s(l.password_hash),
          totp: ou<string>(l.totp),
          totpUltimoPasso: ou<number>(l.totp_last_step),
        }
      : null
  }

  atualizaPessoa(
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
    const vals: unknown[] = []
    const col: Record<string, string> = {
      nome: 'name',
      foto: 'photo',
      idioma: 'language',
      senhaHash: 'password_hash',
      totp: 'totp',
    }
    for (const [k, v] of Object.entries(d)) {
      if (v === undefined || !col[k]) continue
      sets.push(`${col[k]} = ?`)
      vals.push(v)
    }
    if (d.totp !== undefined) sets.push('totp_last_step = NULL')
    if (sets.length) this.roda(`UPDATE people SET ${sets.join(', ')} WHERE id = ?`, ...vals, id)
    return this.pessoa(id)
  }

  gastaPassoTotp(id: Id, passo: number): boolean {
    const r = this.roda(
      'UPDATE people SET totp_last_step = ? WHERE id = ? AND (totp_last_step IS NULL OR totp_last_step < ?)',
      passo,
      id,
      passo,
    )
    return r.changes > 0
  }

  pessoa(id: Id): Person | null {
    const l = this.um('SELECT * FROM people WHERE id = ?', id)
    return l ? this.paraPessoa(l) : null
  }

  protected paraPessoa(l: Linha): Person {
    return {
      id: s(l.id),
      email: s(l.email),
      nome: s(l.name),
      foto: ou<string>(l.photo),
      idioma: (ou<string>(l.language) ?? 'pt-BR') as WorkspaceLanguage,
      doisFatores: Boolean(l.totp),
      criadoEm: n(l.created_at),
    }
  }

  contaPessoas() {
    return n(this.um('SELECT count(*) AS c FROM people')?.c)
  }

  criaSessao(
    tokenHash: string,
    pessoaId: Id,
    duracaoMs: number,
    tipo: 'browser' | 'token' = 'browser',
    nome = '',
  ) {
    const agora = Date.now()
    this.roda(
      'INSERT INTO sessions (token_hash, person_id, expires_at, created_at, type, name, used_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      tokenHash,
      pessoaId,
      agora + duracaoMs,
      agora,
      tipo,
      nome.slice(0, 120),
      agora,
    )
  }

  pessoaDaSessao(tokenHash: string, tipo: 'browser' | 'token' = 'browser'): Person | null {
    const agora = Date.now()
    const l = this.um(
      `SELECT p.*, s.used_at AS s_usado FROM sessions s JOIN people p ON p.id = s.person_id
        WHERE s.token_hash = ? AND s.type = ? AND s.expires_at > ?`,
      tokenHash,
      tipo,
      agora,
    )
    if (!l) return null
    if (n(l.s_usado) < agora - 60_000)
      this.roda('UPDATE sessions SET used_at = ? WHERE token_hash = ?', agora, tokenHash)
    return this.paraPessoa(l)
  }

  apagaSessao(tokenHash: string) {
    this.roda('DELETE FROM sessions WHERE token_hash = ?', tokenHash)
  }

  sessoesDe(pessoaId: Id, atualHash: string | null): Session[] {
    return this.todos(
      'SELECT * FROM sessions WHERE person_id = ? AND expires_at > ? ORDER BY coalesce(used_at, created_at) DESC',
      pessoaId,
      Date.now(),
    ).map((l) => ({
      id: s(l.token_hash).slice(0, 16),
      tipo: (s(l.type) || 'browser') as Session['tipo'],
      nome: s(l.name),
      criadoEm: n(l.created_at),
      usadoEm: l.used_at === null || l.used_at === undefined ? null : n(l.used_at),
      expiraEm: s(l.type) === 'token' ? null : n(l.expires_at),
      atual: s(l.token_hash) === atualHash,
    }))
  }

  fechaSessaoPorId(pessoaId: Id, id: string) {
    const r = this.sql
      .query('DELETE FROM sessions WHERE person_id = ? AND substr(token_hash, 1, 16) = ?')
      .run(pessoaId, id)
    return r.changes > 0
  }

  apagaTokens(pessoaId: Id): number {
    return this.roda("DELETE FROM sessions WHERE person_id = ? AND type = 'token'", pessoaId).changes
  }

  contaTokens(pessoaId: Id): number {
    return n(
      this.um(
        "SELECT count(*) AS c FROM sessions WHERE person_id = ? AND type = 'token' AND expires_at > ?",
        pessoaId,
        Date.now(),
      )?.c,
    )
  }

  fechaOutrasSessoes(pessoaId: Id, manterHash: string | null) {
    this.roda(
      "DELETE FROM sessions WHERE person_id = ? AND type = 'browser' AND token_hash != ?",
      pessoaId,
      manterHash ?? '',
    )
  }

  criaConvite(d: Pick<Invite, 'workspaceId' | 'email' | 'cargo' | 'criadoPor'>): Invite {
    const c: Invite = {
      ...d,
      email: d.email.trim().toLowerCase(),
      id: novoId(),
      token: Buffer.from(crypto.getRandomValues(new Uint8Array(18))).toString('base64url'),
      criadoEm: Date.now(),
      aceitoEm: null,
    }
    this.roda(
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

  protected paraConvite(l: Linha): Invite {
    return {
      id: s(l.id),
      workspaceId: s(l.workspace_id),
      email: s(l.email),
      cargo: s(l.role) as Role,
      token: s(l.token),
      criadoPor: ou(l.created_by),
      criadoEm: n(l.created_at),
      aceitoEm: l.accepted_at === null || l.accepted_at === undefined ? null : n(l.accepted_at),
    }
  }

  convites(workspaceId: Id): Invite[] {
    return this.todos(
      'SELECT * FROM invites WHERE workspace_id = ? AND accepted_at IS NULL ORDER BY created_at DESC',
      workspaceId,
    ).map((l) => this.paraConvite(l))
  }

  convitePorToken(token: string): Invite | null {
    const l = this.um('SELECT * FROM invites WHERE token = ? AND accepted_at IS NULL', token)
    return l ? this.paraConvite(l) : null
  }

  aceitaConvite(this: Banco, token: string, pessoaId: Id) {
    const c = this.convitePorToken(token)
    if (!c) return null
    this.adicionaMembro(c.workspaceId, pessoaId, c.cargo)
    this.roda('UPDATE invites SET accepted_at = ? WHERE id = ?', Date.now(), c.id)
    return c
  }

  apagaConvite(workspaceId: Id, id: Id) {
    this.roda('DELETE FROM invites WHERE workspace_id = ? AND id = ?', workspaceId, id)
  }

  preferencias(workspaceId: Id, pessoaId: Id): Preferences {
    const l = this.um(
      'SELECT data FROM preferences WHERE workspace_id = ? AND person_id = ?',
      workspaceId,
      pessoaId,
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

  definePreferencias(workspaceId: Id, pessoaId: Id, p: Preferences) {
    this.roda(
      `INSERT INTO preferences VALUES (?, ?, ?)
        ON CONFLICT (workspace_id, person_id) DO UPDATE SET data = excluded.data`,
      workspaceId,
      pessoaId,
      JSON.stringify(p),
    )
    return p
  }

  quemQuerAviso(this: Banco, workspaceId: Id, tipo: keyof Preferences['notificacoes']['tipos']) {
    return this.membros(workspaceId).filter((m) => {
      const p = this.preferencias(workspaceId, m.id)
      return p.notificacoes.email && p.notificacoes.tipos[tipo]
    })
  }

  criaWorkspace(nome: string, donoId: Id): Workspace {
    const w: Workspace = {
      id: novoId(),
      nome: nome.trim(),
      criadoEm: Date.now(),
      ajustes: { ...DEFAULT_SETTINGS, simbolo: randomSymbol() },
    }
    this.sql.transaction(() => {
      this.roda(
        'INSERT INTO workspaces VALUES (?, ?, ?, ?)',
        w.id,
        w.nome,
        JSON.stringify(w.ajustes),
        w.criadoEm,
      )
      this.roda(
        'INSERT INTO members (workspace_id, person_id, role, created_at) VALUES (?, ?, ?, ?)',
        w.id,
        donoId,
        'owner',
        w.criadoEm,
      )
    })()
    return w
  }

  workspace(id: Id): Workspace | null {
    const l = this.um('SELECT * FROM workspaces WHERE id = ?', id)
    return l ? paraWorkspace(l) : null
  }
}
