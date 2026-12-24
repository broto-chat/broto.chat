import type { Id, Meeting, MeetingAction, MeetingAudio, MeetingSnippet, MeetingSummary } from '@broto/tipos'
import { BaseDatabase } from '../base'
import { n, newId, s, toAction, toMeeting, toMeetingAudio, toSnippet } from '../lines'

export class Meetings extends BaseDatabase {
  createMeeting(
    d: Pick<Meeting, 'workspaceId' | 'pessoaId' | 'titulo' | 'inicio' | 'evento'> &
      Partial<Pick<Meeting, 'modelo' | 'notas' | 'serie'>>,
  ): Meeting {
    const id = newId()
    const notes = d.notas ?? ''
    this.exec(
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
      notes,
      notes,
      d.serie ?? null,
    )
    return this.meeting(id) as Meeting
  }

  meeting(id: Id): Meeting | null {
    const l = this.um('SELECT * FROM meetings WHERE id = ?', id)
    return l ? toMeeting(l) : null
  }

  meetingsOf(workspaceId: Id, personId: Id, limit = 200): Meeting[] {
    return this.all(
      'SELECT * FROM meetings WHERE workspace_id = ? AND person_id = ? ORDER BY started_at DESC LIMIT ?',
      workspaceId,
      personId,
      limit,
    ).map(toMeeting)
  }

  meetingsIn(state: Meeting['estado']): Meeting[] {
    return this.all('SELECT * FROM meetings WHERE state = ?', state).map(toMeeting)
  }

  changeMeeting(
    id: Id,
    d: Partial<Pick<Meeting, 'titulo' | 'fim' | 'estado' | 'notas' | 'resumo' | 'erro' | 'modelo'>>,
  ): Meeting | null {
    const map = {
      titulo: 'title',
      fim: 'ended_at',
      estado: 'state',
      notas: 'notes',
      resumo: 'summary',
      erro: 'error',
      modelo: 'model',
    } as const
    const fields: string[] = []
    const args: unknown[] = []
    for (const [k, column] of Object.entries(map)) {
      const v = d[k as keyof typeof d]
      if (v === undefined) continue
      fields.push(`${column} = ?`)
      args.push(v)
    }
    if (fields.length) this.exec(`UPDATE meetings SET ${fields.join(', ')} WHERE id = ?`, ...args, id)
    return this.meeting(id)
  }

  deleteMeeting(id: Id) {
    this.exec('DELETE FROM meetings WHERE id = ?', id)
  }

  createSnippet(d: Omit<MeetingSnippet, 'id'>): MeetingSnippet {
    const t = { id: newId(), ...d }
    this.exec(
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

  snippetsOf(meetingId: Id): MeetingSnippet[] {
    return this.all(
      'SELECT * FROM meeting_segments WHERE meeting_id = ? ORDER BY start_ms, speaker',
      meetingId,
    ).map(toSnippet)
  }

  deleteSnippet(id: Id) {
    this.exec('DELETE FROM meeting_segments WHERE id = ?', id)
  }

  changeSnippetText(id: Id, text: string) {
    this.exec('UPDATE meeting_segments SET text = ? WHERE id = ?', text, id)
  }

  swapMeetingActions(
    r: Pick<Meeting, 'id' | 'workspaceId' | 'pessoaId'>,
    actions: { texto: string; dono: string | null; prazo: string | null; feita: boolean }[],
  ): MeetingAction[] {
    const before = new Map(this.meetingActions(r.id).map((a) => [a.texto.toLowerCase(), a]))
    this.exec('DELETE FROM meeting_actions WHERE meeting_id = ?', r.id)
    const now = Date.now()
    for (const [order, a] of actions.entries()) {
      const old = before.get(a.texto.toLowerCase())
      this.exec(
        `INSERT INTO meeting_actions (id, meeting_id, workspace_id, person_id, text, owner, due, done, task_id,
          sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        old?.id ?? newId(),
        r.id,
        r.workspaceId,
        r.pessoaId,
        a.texto.slice(0, 500),
        a.dono?.slice(0, 120) ?? null,
        a.prazo?.slice(0, 120) ?? null,
        old?.feita || a.feita ? 1 : 0,
        old?.tarefaId ?? null,
        order,
        old?.criadaEm ?? now,
      )
    }
    return this.meetingActions(r.id)
  }

  meetingActions(meetingId: Id): MeetingAction[] {
    return this.all('SELECT * FROM meeting_actions WHERE meeting_id = ? ORDER BY sort_order', meetingId).map(
      toAction,
    )
  }

  action(id: Id): (MeetingAction & { pessoaId: Id; workspaceId: Id }) | null {
    const l = this.um('SELECT * FROM meeting_actions WHERE id = ?', id)
    return l ? { ...toAction(l), pessoaId: s(l.person_id), workspaceId: s(l.workspace_id) } : null
  }

  openActions(workspaceId: Id, personId: Id, limit = 100): (MeetingAction & { titulo: string })[] {
    return this.all(
      `SELECT a.*, r.title AS title FROM meeting_actions a JOIN meetings r ON r.id = a.meeting_id
       WHERE a.workspace_id = ? AND a.person_id = ? AND a.done = 0 ORDER BY r.started_at DESC, a.sort_order LIMIT ?`,
      workspaceId,
      personId,
      limit,
    ).map((l) => ({ ...toAction(l), titulo: s(l.title) }))
  }

  changeAction(id: Id, d: { feita?: boolean; tarefaId?: Id }) {
    if (d.feita !== undefined)
      this.exec('UPDATE meeting_actions SET done = ? WHERE id = ?', d.feita ? 1 : 0, id)
    if (d.tarefaId !== undefined)
      this.exec('UPDATE meeting_actions SET task_id = ? WHERE id = ?', d.tarefaId, id)
  }

  saveSummary(meetingId: Id, model: string, text: string) {
    this.exec('DELETE FROM meeting_summaries WHERE meeting_id = ? AND model = ?', meetingId, model)
    this.exec(
      'INSERT INTO meeting_summaries (id, meeting_id, model, text, created_at) VALUES (?, ?, ?, ?, ?)',
      newId(),
      meetingId,
      model,
      text,
      Date.now(),
    )
  }

  summariesOf(meetingId: Id): MeetingSummary[] {
    return this.all(
      'SELECT * FROM meeting_summaries WHERE meeting_id = ? ORDER BY created_at DESC',
      meetingId,
    ).map((l) => ({
      id: s(l.id),
      modelo: s(l.model) as MeetingSummary['modelo'],
      texto: s(l.text),
      criadoEm: n(l.created_at),
    }))
  }

  seriesModel(workspaceId: Id, personId: Id, series: string): string | null {
    const l = this.um(
      'SELECT model FROM models_by_series WHERE workspace_id = ? AND person_id = ? AND series = ?',
      workspaceId,
      personId,
      series,
    )
    return l ? s(l.model) : null
  }

  saveSeriesModel(workspaceId: Id, personId: Id, series: string, model: string) {
    this.exec(
      `INSERT INTO models_by_series (workspace_id, person_id, series, model) VALUES (?, ?, ?, ?)
       ON CONFLICT (workspace_id, person_id, series) DO UPDATE SET model = excluded.model`,
      workspaceId,
      personId,
      series,
      model,
    )
  }

  voiceDictionary(workspaceId: Id): string[] {
    return this.all(
      'SELECT term FROM voice_dictionary WHERE workspace_id = ? ORDER BY term',
      workspaceId,
    ).map((l) => s(l.term))
  }

  putInDictionary(workspaceId: Id, term: string) {
    const t = term.trim().slice(0, 80)
    if (!t) return
    this.exec(
      'INSERT OR IGNORE INTO voice_dictionary (workspace_id, term, created_at) VALUES (?, ?, ?)',
      workspaceId,
      t,
      Date.now(),
    )
  }

  takeFromDictionary(workspaceId: Id, term: string) {
    this.exec('DELETE FROM voice_dictionary WHERE workspace_id = ? AND term = ?', workspaceId, term)
  }

  createMeetingAudio(
    d: Pick<MeetingAudio, 'reuniaoId' | 'quem' | 'inicioMs' | 'fimMs' | 'tipo'>,
  ): MeetingAudio {
    const id = newId()
    this.exec(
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
    return this.meetingAudio(id) as MeetingAudio
  }

  meetingAudio(id: Id): MeetingAudio | null {
    const l = this.um('SELECT * FROM meeting_audios WHERE id = ?', id)
    return l ? toMeetingAudio(l) : null
  }

  meetingAudios(meetingId: Id): MeetingAudio[] {
    return this.all(
      'SELECT * FROM meeting_audios WHERE meeting_id = ? ORDER BY start_ms, speaker',
      meetingId,
    ).map(toMeetingAudio)
  }

  pendingAudios(limit = 50): MeetingAudio[] {
    return this.all(
      "SELECT * FROM meeting_audios WHERE state = 'pending' ORDER BY created_at LIMIT ?",
      limit,
    ).map(toMeetingAudio)
  }

  changeMeetingAudio(id: Id, d: Partial<Pick<MeetingAudio, 'estado' | 'tentativas' | 'erro'>>) {
    const current = this.meetingAudio(id)
    if (!current) return
    this.exec(
      'UPDATE meeting_audios SET state = ?, attempts = ?, error = ? WHERE id = ?',
      d.estado ?? current.estado,
      d.tentativas ?? current.tentativas,
      d.erro === undefined ? current.erro : d.erro,
      id,
    )
  }

  meetingsWithOldAudio(before: number): Id[] {
    return this.all(
      `SELECT DISTINCT a.meeting_id AS id FROM meeting_audios a JOIN meetings r ON r.id = a.meeting_id
       WHERE r.ended_at IS NOT NULL AND r.ended_at < ?`,
      before,
    ).map((l) => s(l.id))
  }

  forgetMeetingAudios(meetingId: Id) {
    this.exec('DELETE FROM meeting_audios WHERE meeting_id = ?', meetingId)
  }
}
