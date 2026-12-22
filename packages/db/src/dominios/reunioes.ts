import type { AcaoDeReuniao, AudioDeReuniao, Id, ResumoDeReuniao, Reuniao, TrechoReuniao } from '@broto/tipos'
import { BaseBanco } from '../base'
import { n, novoId, paraAcao, paraAudioDeReuniao, paraReuniao, paraTrecho, s } from '../linhas'

export class Reunioes extends BaseBanco {
  criaReuniao(
    d: Pick<Reuniao, 'workspaceId' | 'pessoaId' | 'titulo' | 'inicio' | 'evento'> &
      Partial<Pick<Reuniao, 'modelo' | 'notas' | 'serie'>>,
  ): Reuniao {
    const id = novoId()
    const notas = d.notas ?? ''
    this.roda(
      `INSERT INTO meetings (id, workspace_id, person_id, title, started_at, event, created_at, model, notes,
        initial_notes, series) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.pessoaId,
      d.titulo,
      d.inicio,
      d.evento ? JSON.stringify(d.evento) : null,
      Date.now(),
      d.modelo ?? 'general',
      notas,
      notas,
      d.serie ?? null,
    )
    return this.reuniao(id) as Reuniao
  }

  reuniao(id: Id): Reuniao | null {
    const l = this.um('SELECT * FROM meetings WHERE id = ?', id)
    return l ? paraReuniao(l) : null
  }

  reunioesDa(workspaceId: Id, pessoaId: Id, limite = 200): Reuniao[] {
    return this.todos(
      'SELECT * FROM meetings WHERE workspace_id = ? AND person_id = ? ORDER BY started_at DESC LIMIT ?',
      workspaceId,
      pessoaId,
      limite,
    ).map(paraReuniao)
  }

  reunioesEm(estado: Reuniao['estado']): Reuniao[] {
    return this.todos('SELECT * FROM meetings WHERE state = ?', estado).map(paraReuniao)
  }

  mudaReuniao(
    id: Id,
    d: Partial<Pick<Reuniao, 'titulo' | 'fim' | 'estado' | 'notas' | 'resumo' | 'erro' | 'modelo'>>,
  ): Reuniao | null {
    const mapa = {
      titulo: 'title',
      fim: 'ended_at',
      estado: 'state',
      notas: 'notes',
      resumo: 'summary',
      erro: 'error',
      modelo: 'model',
    } as const
    const campos: string[] = []
    const args: unknown[] = []
    for (const [k, col] of Object.entries(mapa)) {
      const v = d[k as keyof typeof d]
      if (v === undefined) continue
      campos.push(`${col} = ?`)
      args.push(v)
    }
    if (campos.length) this.roda(`UPDATE meetings SET ${campos.join(', ')} WHERE id = ?`, ...args, id)
    return this.reuniao(id)
  }

  apagaReuniao(id: Id) {
    this.roda('DELETE FROM meetings WHERE id = ?', id)
  }

  criaTrecho(d: Omit<TrechoReuniao, 'id'>): TrechoReuniao {
    const t = { id: novoId(), ...d }
    this.roda(
      'INSERT INTO meeting_segments (id, meeting_id, speaker, start_ms, end_ms, text) VALUES (?, ?, ?, ?, ?, ?)',
      t.id,
      t.reuniaoId,
      t.quem,
      t.inicioMs,
      t.fimMs,
      t.texto,
    )
    return t
  }

  trechosDa(reuniaoId: Id): TrechoReuniao[] {
    return this.todos(
      'SELECT * FROM meeting_segments WHERE meeting_id = ? ORDER BY start_ms, speaker',
      reuniaoId,
    ).map(paraTrecho)
  }

  apagaTrecho(id: Id) {
    this.roda('DELETE FROM meeting_segments WHERE id = ?', id)
  }

  mudaTextoDoTrecho(id: Id, texto: string) {
    this.roda('UPDATE meeting_segments SET text = ? WHERE id = ?', texto, id)
  }

  trocaAcoesDaReuniao(
    r: Pick<Reuniao, 'id' | 'workspaceId' | 'pessoaId'>,
    acoes: { texto: string; dono: string | null; prazo: string | null; feita: boolean }[],
  ): AcaoDeReuniao[] {
    const antes = new Map(this.acoesDaReuniao(r.id).map((a) => [a.texto.toLowerCase(), a]))
    this.roda('DELETE FROM meeting_actions WHERE meeting_id = ?', r.id)
    const agora = Date.now()
    for (const [ordem, a] of acoes.entries()) {
      const velha = antes.get(a.texto.toLowerCase())
      this.roda(
        `INSERT INTO meeting_actions (id, meeting_id, workspace_id, person_id, text, owner, due, done, task_id,
          sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        velha?.id ?? novoId(),
        r.id,
        r.workspaceId,
        r.pessoaId,
        a.texto.slice(0, 500),
        a.dono?.slice(0, 120) ?? null,
        a.prazo?.slice(0, 120) ?? null,
        velha?.feita || a.feita ? 1 : 0,
        velha?.tarefaId ?? null,
        ordem,
        velha?.criadaEm ?? agora,
      )
    }
    return this.acoesDaReuniao(r.id)
  }

  acoesDaReuniao(reuniaoId: Id): AcaoDeReuniao[] {
    return this.todos(
      'SELECT * FROM meeting_actions WHERE meeting_id = ? ORDER BY sort_order',
      reuniaoId,
    ).map(paraAcao)
  }

  acao(id: Id): (AcaoDeReuniao & { pessoaId: Id; workspaceId: Id }) | null {
    const l = this.um('SELECT * FROM meeting_actions WHERE id = ?', id)
    return l ? { ...paraAcao(l), pessoaId: s(l.person_id), workspaceId: s(l.workspace_id) } : null
  }

  acoesAbertas(workspaceId: Id, pessoaId: Id, limite = 100): (AcaoDeReuniao & { titulo: string })[] {
    return this.todos(
      `SELECT a.*, r.title AS title FROM meeting_actions a JOIN meetings r ON r.id = a.meeting_id
       WHERE a.workspace_id = ? AND a.person_id = ? AND a.done = 0 ORDER BY r.started_at DESC, a.sort_order LIMIT ?`,
      workspaceId,
      pessoaId,
      limite,
    ).map((l) => ({ ...paraAcao(l), titulo: s(l.title) }))
  }

  mudaAcao(id: Id, d: { feita?: boolean; tarefaId?: Id }) {
    if (d.feita !== undefined)
      this.roda('UPDATE meeting_actions SET done = ? WHERE id = ?', d.feita ? 1 : 0, id)
    if (d.tarefaId !== undefined)
      this.roda('UPDATE meeting_actions SET task_id = ? WHERE id = ?', d.tarefaId, id)
  }

  guardaResumo(reuniaoId: Id, modelo: string, texto: string) {
    this.roda('DELETE FROM meeting_summaries WHERE meeting_id = ? AND model = ?', reuniaoId, modelo)
    this.roda(
      'INSERT INTO meeting_summaries (id, meeting_id, model, text, created_at) VALUES (?, ?, ?, ?, ?)',
      novoId(),
      reuniaoId,
      modelo,
      texto,
      Date.now(),
    )
  }

  resumosDa(reuniaoId: Id): ResumoDeReuniao[] {
    return this.todos(
      'SELECT * FROM meeting_summaries WHERE meeting_id = ? ORDER BY created_at DESC',
      reuniaoId,
    ).map((l) => ({
      id: s(l.id),
      modelo: s(l.model) as ResumoDeReuniao['modelo'],
      texto: s(l.text),
      criadoEm: n(l.created_at),
    }))
  }

  modeloDaSerie(workspaceId: Id, pessoaId: Id, serie: string): string | null {
    const l = this.um(
      'SELECT model FROM models_by_series WHERE workspace_id = ? AND person_id = ? AND series = ?',
      workspaceId,
      pessoaId,
      serie,
    )
    return l ? s(l.model) : null
  }

  guardaModeloDaSerie(workspaceId: Id, pessoaId: Id, serie: string, modelo: string) {
    this.roda(
      `INSERT INTO models_by_series (workspace_id, person_id, series, model) VALUES (?, ?, ?, ?)
       ON CONFLICT (workspace_id, person_id, series) DO UPDATE SET model = excluded.model`,
      workspaceId,
      pessoaId,
      serie,
      modelo,
    )
  }

  dicionarioDaVoz(workspaceId: Id): string[] {
    return this.todos(
      'SELECT term FROM voice_dictionary WHERE workspace_id = ? ORDER BY term',
      workspaceId,
    ).map((l) => s(l.term))
  }

  poeNoDicionario(workspaceId: Id, termo: string) {
    const t = termo.trim().slice(0, 80)
    if (!t) return
    this.roda(
      'INSERT OR IGNORE INTO voice_dictionary (workspace_id, term, created_at) VALUES (?, ?, ?)',
      workspaceId,
      t,
      Date.now(),
    )
  }

  tiraDoDicionario(workspaceId: Id, termo: string) {
    this.roda('DELETE FROM voice_dictionary WHERE workspace_id = ? AND term = ?', workspaceId, termo)
  }

  criaAudioDeReuniao(
    d: Pick<AudioDeReuniao, 'reuniaoId' | 'quem' | 'inicioMs' | 'fimMs' | 'tipo'>,
  ): AudioDeReuniao {
    const id = novoId()
    this.roda(
      `INSERT INTO meeting_audios (id, meeting_id, speaker, start_ms, end_ms, type, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.reuniaoId,
      d.quem,
      d.inicioMs,
      d.fimMs,
      d.tipo,
      Date.now(),
    )
    return this.audioDeReuniao(id) as AudioDeReuniao
  }

  audioDeReuniao(id: Id): AudioDeReuniao | null {
    const l = this.um('SELECT * FROM meeting_audios WHERE id = ?', id)
    return l ? paraAudioDeReuniao(l) : null
  }

  audiosDaReuniao(reuniaoId: Id): AudioDeReuniao[] {
    return this.todos(
      'SELECT * FROM meeting_audios WHERE meeting_id = ? ORDER BY start_ms, speaker',
      reuniaoId,
    ).map(paraAudioDeReuniao)
  }

  audiosPendentes(limite = 50): AudioDeReuniao[] {
    return this.todos(
      "SELECT * FROM meeting_audios WHERE state = 'pending' ORDER BY created_at LIMIT ?",
      limite,
    ).map(paraAudioDeReuniao)
  }

  mudaAudioDeReuniao(id: Id, d: Partial<Pick<AudioDeReuniao, 'estado' | 'tentativas' | 'erro'>>) {
    const atual = this.audioDeReuniao(id)
    if (!atual) return
    this.roda(
      'UPDATE meeting_audios SET state = ?, attempts = ?, error = ? WHERE id = ?',
      d.estado ?? atual.estado,
      d.tentativas ?? atual.tentativas,
      d.erro === undefined ? atual.erro : d.erro,
      id,
    )
  }

  reunioesComAudioAntigo(antes: number): Id[] {
    return this.todos(
      `SELECT DISTINCT a.meeting_id AS id FROM meeting_audios a JOIN meetings r ON r.id = a.meeting_id
       WHERE r.ended_at IS NOT NULL AND r.ended_at < ?`,
      antes,
    ).map((l) => s(l.id))
  }

  esqueceAudiosDaReuniao(reuniaoId: Id) {
    this.roda('DELETE FROM meeting_audios WHERE meeting_id = ?', reuniaoId)
  }
}
