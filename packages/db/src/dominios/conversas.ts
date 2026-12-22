import {
  type Acesso,
  type Agente,
  type Conversa,
  type ExcecaoCanal,
  type Id,
  type Mensagem,
  type ModoResposta,
  type Participante,
  type ReducoesConversa,
  reducoesValidas,
  type Vigia,
} from '@broto/tipos'
import { BaseBanco } from '../base'
import { n, novoId, ou, paraConversa, paraMensagem, paraVigia, s } from '../linhas'

export class Conversas extends BaseBanco {
  criaConversa(
    workspaceId: Id,
    tipo: Conversa['tipo'],
    nome: string,
    participantes: Participante[],
    d: { descricao?: string; agenteId?: Id | null } = {},
  ) {
    const c: Conversa = {
      id: novoId(),
      workspaceId,
      tipo,
      nome: nome.trim(),
      descricao: d.descricao ?? '',
      agenteId: d.agenteId ?? null,
      criadoEm: Date.now(),
    }
    this.sql.transaction(() => {
      this.roda(
        'INSERT INTO conversas (id, workspace_id, tipo, nome, descricao, agente_id, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)',
        c.id,
        workspaceId,
        tipo,
        c.nome,
        c.descricao,
        c.agenteId,
        c.criadoEm,
      )
      for (const p of participantes) this.adicionaParticipante(c.id, p)
    })()
    return c
  }

  adicionaParticipante(conversaId: Id, p: Participante) {
    this.roda('INSERT OR IGNORE INTO participantes VALUES (?, ?, ?)', conversaId, p.tipo, p.id)
  }

  removeParticipante(conversaId: Id, p: Participante) {
    this.roda(
      'DELETE FROM participantes WHERE conversa_id = ? AND tipo = ? AND ref_id = ?',
      conversaId,
      p.tipo,
      p.id,
    )
  }

  canais(workspaceId: Id): Conversa[] {
    return this.todos("SELECT * FROM conversas WHERE workspace_id = ? AND tipo = 'canal'", workspaceId).map(
      paraConversa,
    )
  }

  conversa(id: Id): Conversa | null {
    const l = this.um('SELECT * FROM conversas WHERE id = ?', id)
    return l ? paraConversa(l) : null
  }

  agentesDasConversasDe(workspaceId: Id, pessoaId: Id): Id[] {
    return this.todos(
      `SELECT DISTINCT a.ref_id FROM participantes a JOIN participantes eu ON eu.conversa_id = a.conversa_id
       JOIN conversas c ON c.id = a.conversa_id
       WHERE c.workspace_id = ? AND eu.tipo = 'pessoa' AND eu.ref_id = ? AND a.tipo = 'agente'`,
      workspaceId,
      pessoaId,
    ).map((l) => s(l.ref_id))
  }

  participantes(conversaId: Id): Participante[] {
    return this.todos('SELECT tipo, ref_id FROM participantes WHERE conversa_id = ?', conversaId).map(
      (l) => ({
        tipo: s(l.tipo) as Participante['tipo'],
        id: s(l.ref_id),
      }),
    )
  }

  conversasDe(workspaceId: Id, pessoaId: Id): Conversa[] {
    return this.todos(
      `SELECT c.*,
        (SELECT max(criado_em) FROM mensagens m WHERE m.conversa_id = c.id AND m.thread_id IS NULL) AS ultima_em,
        (SELECT texto FROM mensagens m WHERE m.conversa_id = c.id AND m.thread_id IS NULL
          ORDER BY m.criado_em DESC LIMIT 1) AS previa_texto,
        (SELECT autor_tipo FROM mensagens m WHERE m.conversa_id = c.id AND m.thread_id IS NULL
          ORDER BY m.criado_em DESC LIMIT 1) AS previa_autor_tipo,
        (SELECT autor_id FROM mensagens m WHERE m.conversa_id = c.id AND m.thread_id IS NULL
          ORDER BY m.criado_em DESC LIMIT 1) AS previa_autor_id,
        (SELECT count(*) FROM mensagens m WHERE m.conversa_id = c.id AND m.thread_id IS NULL
          AND m.criado_em > coalesce((SELECT lida_em FROM leituras l WHERE l.conversa_id = c.id AND l.pessoa_id = ?), 0)
          AND NOT (m.autor_tipo = 'pessoa' AND m.autor_id = ?)) AS nao_lidas
      FROM conversas c
      WHERE c.workspace_id = ? AND EXISTS (
        SELECT 1 FROM participantes p WHERE p.conversa_id = c.id AND p.tipo = 'pessoa' AND p.ref_id = ?)
      ORDER BY c.tipo, c.nome`,
      pessoaId,
      pessoaId,
      workspaceId,
      pessoaId,
    ).map(paraConversa)
  }

  diretaComAgente(workspaceId: Id, pessoaId: Id, agenteId: Id): Conversa | null {
    const l = this.um(
      `SELECT c.* FROM conversas c JOIN participantes p ON p.conversa_id = c.id
       WHERE c.workspace_id = ? AND c.tipo = 'direta' AND c.rapida = 0 AND c.agente_id = ? AND p.tipo = 'pessoa' AND p.ref_id = ?`,
      workspaceId,
      agenteId,
      pessoaId,
    )
    return l ? paraConversa(l) : null
  }

  conversaRapida(workspaceId: Id, pessoaId: Id): Conversa | null {
    const l = this.um(
      `SELECT c.* FROM conversas c JOIN participantes p ON p.conversa_id = c.id
       WHERE c.workspace_id = ? AND c.rapida = 1 AND p.tipo = 'pessoa' AND p.ref_id = ?
       ORDER BY c.criado_em LIMIT 1`,
      workspaceId,
      pessoaId,
    )
    return l ? paraConversa(l) : null
  }

  criaConversaRapida(workspaceId: Id, pessoaId: Id, agente: Agente): Conversa {
    const c = this.criaConversa(
      workspaceId,
      'direta',
      'Quick chat',
      [
        { tipo: 'pessoa', id: pessoaId },
        { tipo: 'agente', id: agente.id },
      ],
      { agenteId: agente.id },
    )
    this.roda('UPDATE conversas SET rapida = 1 WHERE id = ?', c.id)
    return { ...c, rapida: true }
  }

  marcaLida(conversaId: Id, pessoaId: Id) {
    this.roda(
      'INSERT INTO leituras VALUES (?, ?, ?) ON CONFLICT (conversa_id, pessoa_id) DO UPDATE SET lida_em = excluded.lida_em',
      conversaId,
      pessoaId,
      Date.now(),
    )
  }

  atualizaConversa(
    id: Id,
    d: {
      nome?: string
      descricao?: string
      permissoes?: ExcecaoCanal[]
      arquivada?: boolean
      respostas?: Record<Id, ModoResposta>
    },
  ) {
    const c = this.conversa(id)
    if (!c) return null
    this.roda(
      'UPDATE conversas SET nome = ?, descricao = ?, permissoes = ?, arquivada = ?, respostas = ? WHERE id = ?',
      d.nome?.trim() || c.nome,
      d.descricao ?? c.descricao,
      JSON.stringify(d.permissoes ?? c.permissoes ?? []),
      (d.arquivada ?? c.arquivada) ? 1 : 0,
      JSON.stringify(d.respostas ?? c.respostas ?? {}),
      id,
    )
    return this.conversa(id)
  }

  apagaConversa(id: Id) {
    this.roda('DELETE FROM conversas WHERE id = ?', id)
  }

  reducoesConversa(conversaId: Id, agenteId: Id): ReducoesConversa | null {
    try {
      const linhas = this.todos(
        'SELECT grupo, acesso FROM conversa_escopo WHERE conversa_id = ? AND agente_id = ?',
        conversaId,
        agenteId,
      )
      return reducoesValidas(Object.fromEntries(linhas.map((l) => [s(l.grupo), s(l.acesso)])))
    } catch {
      return null
    }
  }

  reducaoConversa(
    conversaId: Id,
    agenteId: Id,
    grupo: string,
  ): { acesso: Acesso; anterior: Acesso | null; pessoaId: Id | null; criadoEm: number } | null {
    const l = this.um(
      'SELECT * FROM conversa_escopo WHERE conversa_id = ? AND agente_id = ? AND grupo = ?',
      conversaId,
      agenteId,
      grupo,
    )
    if (!l) return null
    return {
      acesso: s(l.acesso) as Acesso,
      anterior: ou(l.anterior) as Acesso | null,
      pessoaId: ou(l.pessoa_id),
      criadoEm: n(l.criado_em),
    }
  }

  reduzConversa(conversaId: Id, agenteId: Id, grupo: string, acesso: Acesso, pessoaId: Id) {
    const antes = this.reducaoConversa(conversaId, agenteId, grupo)
    this.roda(
      `INSERT INTO conversa_escopo (conversa_id, agente_id, grupo, acesso, anterior, pessoa_id, criado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (conversa_id, agente_id, grupo)
       DO UPDATE SET acesso = excluded.acesso, anterior = excluded.anterior,
         pessoa_id = excluded.pessoa_id, criado_em = excluded.criado_em`,
      conversaId,
      agenteId,
      grupo,
      acesso,
      antes?.acesso ?? null,
      pessoaId,
      Date.now(),
    )
  }

  voltaReducaoConversa(conversaId: Id, agenteId: Id, grupo: string) {
    const r = this.reducaoConversa(conversaId, agenteId, grupo)
    if (!r) return
    if (r.anterior)
      this.roda(
        'UPDATE conversa_escopo SET acesso = ?, anterior = NULL, pessoa_id = NULL, criado_em = 0 WHERE conversa_id = ? AND agente_id = ? AND grupo = ?',
        r.anterior,
        conversaId,
        agenteId,
        grupo,
      )
    else
      this.roda(
        'DELETE FROM conversa_escopo WHERE conversa_id = ? AND agente_id = ? AND grupo = ?',
        conversaId,
        agenteId,
        grupo,
      )
  }

  criaMensagem(
    d: Omit<Mensagem, 'id' | 'criadoEm' | 'partes' | 'threadId' | 'execucaoId'> &
      Partial<Pick<Mensagem, 'partes' | 'threadId' | 'execucaoId'>>,
  ): Mensagem {
    const m: Mensagem = {
      id: novoId(),
      conversaId: d.conversaId,
      threadId: d.threadId ?? null,
      autorTipo: d.autorTipo,
      autorId: d.autorId,
      texto: d.texto,
      partes: d.partes ?? [],
      execucaoId: d.execucaoId ?? null,
      criadoEm: Date.now(),
    }
    this.roda(
      'INSERT INTO mensagens VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      m.id,
      m.conversaId,
      m.threadId,
      m.autorTipo,
      m.autorId,
      m.texto,
      JSON.stringify(m.partes),
      m.execucaoId,
      m.criadoEm,
    )
    return m
  }

  buscaMensagens(
    workspaceId: Id,
    pessoaId: Id,
    consulta: string,
    o: { autorId?: Id; conversaId?: Id; limite?: number } = {},
  ): { mensagem: Mensagem; trecho: string }[] {
    const palavras = consulta
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((x) => x.length > 1)
      .slice(0, 12)
    if (!palavras.length) return []
    const filtros: string[] = []
    const args: unknown[] = []
    if (o.autorId) {
      filtros.push('AND m.autor_id = ?')
      args.push(o.autorId)
    }
    if (o.conversaId) {
      filtros.push('AND m.conversa_id = ?')
      args.push(o.conversaId)
    }
    return this.todos(
      `SELECT m.*, snippet(mensagens_busca, 0, char(2), char(3), '…', 16) AS trecho
       FROM mensagens_busca b JOIN mensagens m ON m.rowid = b.rowid
       JOIN conversas c ON c.id = m.conversa_id
       WHERE mensagens_busca MATCH ? AND c.workspace_id = ? AND m.autor_tipo != 'sistema'
         AND EXISTS (SELECT 1 FROM participantes p
                     WHERE p.conversa_id = m.conversa_id AND p.tipo = 'pessoa' AND p.ref_id = ?)
         ${filtros.join(' ')}
       ORDER BY m.criado_em DESC, m.rowid DESC LIMIT ?`,
      palavras.map((x) => `"${x}"*`).join(' '),
      workspaceId,
      pessoaId,
      ...args,
      Math.min(o.limite ?? 30, 100),
    ).map((l) => ({ mensagem: paraMensagem(l), trecho: s(l.trecho).replace(/\s+/g, ' ').trim() }))
  }

  mensagensComEnqueteAberta(): Mensagem[] {
    return this.todos(
      `SELECT * FROM mensagens WHERE partes LIKE '%"tipo":"enquete"%' AND partes LIKE '%"fechada":false%'`,
    ).map(paraMensagem)
  }

  criaVigia(v: Omit<Vigia, 'id' | 'estado' | 'criadoEm' | 'disparouEm'> & { tokenHash?: string }): Vigia {
    const id = novoId()
    this.roda(
      `INSERT INTO vigias (id, workspace_id, agente_id, conversa_id, thread_id, pessoa_id, tipo, alvo, motivo, estado,
         proxima_em, expira_em, token_hash, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ativa', ?, ?, ?, ?)`,
      id,
      v.workspaceId,
      v.agenteId,
      v.conversaId,
      v.threadId,
      v.pessoaId,
      v.tipo,
      JSON.stringify(v.alvo),
      v.motivo,
      v.proximaEm,
      v.expiraEm,
      v.tokenHash ?? null,
      Date.now(),
    )
    return this.vigia(id) as Vigia
  }

  vigia(id: Id): Vigia | null {
    const l = this.um('SELECT * FROM vigias WHERE id = ?', id)
    return l ? paraVigia(l) : null
  }

  vigiaDoToken(tokenHash: string): Vigia | null {
    const l = this.um("SELECT * FROM vigias WHERE token_hash = ? AND estado = 'ativa'", tokenHash)
    return l ? paraVigia(l) : null
  }

  vigiasVencidas(agora: number, limite = 100): Vigia[] {
    return this.todos(
      "SELECT * FROM vigias WHERE estado = 'ativa' AND proxima_em <= ? ORDER BY proxima_em LIMIT ?",
      agora,
      limite,
    ).map(paraVigia)
  }

  vigiasDoAgente(agenteId: Id, soAtivas = true): Vigia[] {
    return this.todos(
      `SELECT * FROM vigias WHERE agente_id = ? ${soAtivas ? "AND estado = 'ativa'" : ''} ORDER BY criado_em DESC LIMIT 50`,
      agenteId,
    ).map(paraVigia)
  }

  atualizaVigia(id: Id, d: Partial<Pick<Vigia, 'estado' | 'proximaEm' | 'alvo' | 'disparouEm'>>) {
    const campos: string[] = []
    const args: unknown[] = []
    if (d.estado) campos.push('estado = ?') && args.push(d.estado)
    if (d.proximaEm !== undefined) campos.push('proxima_em = ?') && args.push(d.proximaEm)
    if (d.alvo) campos.push('alvo = ?') && args.push(JSON.stringify(d.alvo))
    if (d.disparouEm !== undefined) campos.push('disparou_em = ?') && args.push(d.disparouEm)
    if (campos.length) this.roda(`UPDATE vigias SET ${campos.join(', ')} WHERE id = ?`, ...args, id)
    return this.vigia(id)
  }
}
