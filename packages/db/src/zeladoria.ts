import { randomUUID } from 'node:crypto'
import type {
  FindingState,
  FindingType,
  FolderMeasurement,
  HousekeepingDecision,
  HousekeepingFinding,
  Id,
  Run,
} from '@broto/tipos'
import type { Banco } from './index'

export const MIGRACAO_ZELADORIA = `
  CREATE TABLE zeladoria (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL,
    chave TEXT NOT NULL,
    tarefa_id TEXT,
    agente_id TEXT,
    pasta TEXT,
    motivo TEXT NOT NULL,
    pergunta TEXT,
    estado TEXT NOT NULL DEFAULT 'aberto',
    decisao TEXT,
    ate INTEGER,
    criado_em INTEGER NOT NULL,
    atualizado_em INTEGER NOT NULL,
    UNIQUE (workspace_id, chave)
  );
  CREATE INDEX zeladoria_abertos ON zeladoria (workspace_id, estado) WHERE estado <> 'resolvido';
`

export const MIGRACAO_PASTAS = `
  CREATE TABLE zeladoria_pastas (
    agente_id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    maquina_id TEXT,
    trabalhos_kb INTEGER NOT NULL,
    pasta_kb INTEGER NOT NULL,
    compartilhada_kb INTEGER NOT NULL,
    livre_kb INTEGER NOT NULL,
    total_kb INTEGER NOT NULL,
    medido_em INTEGER NOT NULL
  );
  CREATE INDEX zeladoria_pastas_ws ON zeladoria_pastas (workspace_id);
`

type Linha = Record<string, unknown>

const paraMedicao = (l: Linha): FolderMeasurement => ({
  agenteId: String(l.agent_id),
  maquinaId: l.machine_id == null ? null : String(l.machine_id),
  trabalhosKb: Number(l.work_kb),
  pastaKb: Number(l.folder_kb),
  compartilhadaKb: Number(l.shared_kb),
  livreKb: Number(l.free_kb),
  totalKb: Number(l.total_kb),
  medidoEm: Number(l.measured_at),
})

const textoOuNulo = (v: unknown) => (v == null ? null : String(v))

const paraAchado = (l: Linha): HousekeepingFinding => ({
  id: String(l.id),
  workspaceId: String(l.workspace_id),
  tipo: String(l.type) as FindingType,
  chave: String(l.key),
  tarefaId: textoOuNulo(l.task_id),
  agenteId: textoOuNulo(l.agent_id),
  pasta: textoOuNulo(l.folder),
  motivo: String(l.reason),
  pergunta: textoOuNulo(l.question),
  estado: String(l.state) as FindingState,
  decisao: textoOuNulo(l.decision) as HousekeepingDecision | null,
  ate: l.until == null ? null : Number(l.until),
  criadoEm: Number(l.created_at),
  atualizadoEm: Number(l.updated_at),
})

export type NovoAchado = Pick<
  HousekeepingFinding,
  'workspaceId' | 'tipo' | 'chave' | 'tarefaId' | 'agenteId' | 'pasta' | 'motivo'
>

export type MudancaAchado = Partial<
  Pick<HousekeepingFinding, 'estado' | 'decisao' | 'ate' | 'motivo' | 'pergunta'>
>

export class TabelaZeladoria {
  constructor(private readonly banco: Banco) {}

  private um(q: string, ...p: unknown[]) {
    return this.banco.sql.query(q).get(...(p as never[])) as Linha | null
  }

  private todos(q: string, ...p: unknown[]) {
    return this.banco.sql.query(q).all(...(p as never[])) as Linha[]
  }

  achado(id: Id): HousekeepingFinding | null {
    const l = this.um('SELECT * FROM housekeeping WHERE id = ?', id)
    return l ? paraAchado(l) : null
  }

  porChave(workspaceId: Id, chave: string): HousekeepingFinding | null {
    const l = this.um('SELECT * FROM housekeeping WHERE workspace_id = ? AND key = ?', workspaceId, chave)
    return l ? paraAchado(l) : null
  }

  abre(d: NovoAchado): HousekeepingFinding {
    const agora = Date.now()
    this.banco.sql
      .query(
        `INSERT INTO housekeeping (id, workspace_id, type, key, task_id, agent_id, folder, reason, state, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)
          ON CONFLICT (workspace_id, key) DO UPDATE SET type = excluded.type, reason = excluded.reason,
            agent_id = excluded.agent_id, state = 'open', decision = NULL, until = NULL, question = NULL,
            updated_at = excluded.updated_at`,
      )
      .run(
        randomUUID(),
        d.workspaceId,
        d.tipo,
        d.chave,
        d.tarefaId,
        d.agenteId,
        d.pasta,
        d.motivo.slice(0, 500),
        agora,
        agora,
      )
    return this.porChave(d.workspaceId, d.chave) as HousekeepingFinding
  }

  muda(id: Id, d: MudancaAchado): HousekeepingFinding | null {
    const a = this.achado(id)
    if (!a) return null
    this.banco.sql
      .query(
        'UPDATE housekeeping SET state = ?, decision = ?, until = ?, reason = ?, question = ?, updated_at = ? WHERE id = ?',
      )
      .run(
        d.estado ?? a.estado,
        d.decisao === undefined ? a.decisao : d.decisao,
        d.ate === undefined ? a.ate : d.ate,
        (d.motivo ?? a.motivo).slice(0, 500),
        d.pergunta === undefined ? a.pergunta : d.pergunta,
        Date.now(),
        id,
      )
    return this.achado(id)
  }

  abertos(workspaceId: Id): HousekeepingFinding[] {
    return this.todos(
      "SELECT * FROM housekeeping WHERE workspace_id = ? AND state <> 'resolved' ORDER BY created_at",
      workspaceId,
    ).map(paraAchado)
  }

  execucoesDaTarefa(tarefaId: Id, limite = 20): Run[] {
    return this.todos(
      'SELECT id FROM runs WHERE task_id = ? ORDER BY created_at DESC LIMIT ?',
      tarefaId,
      limite,
    )
      .map((l) => this.banco.execucao(String(l.id)))
      .filter((e): e is Run => e !== null)
  }

  execucaoPorPrefixo(agenteId: Id, prefixo: string): Run | null {
    if (!/^[A-Za-z0-9_-]{6,}$/.test(prefixo)) return null
    const l = this.um(
      'SELECT id FROM runs WHERE agent_id = ? AND substr(id, 1, ?) = ? ORDER BY created_at DESC LIMIT 1',
      agenteId,
      prefixo.length,
      prefixo,
    )
    return l ? this.banco.execucao(String(l.id)) : null
  }

  guardaMedicao(workspaceId: Id, m: FolderMeasurement) {
    this.banco.sql
      .query(
        `INSERT INTO housekeeping_folders (agent_id, workspace_id, machine_id, work_kb, folder_kb, shared_kb, free_kb, total_kb, measured_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (agent_id) DO UPDATE SET machine_id = excluded.machine_id, work_kb = excluded.work_kb,
            folder_kb = excluded.folder_kb, shared_kb = excluded.shared_kb, free_kb = excluded.free_kb,
            total_kb = excluded.total_kb, measured_at = excluded.measured_at`,
      )
      .run(
        m.agenteId,
        workspaceId,
        m.maquinaId,
        m.trabalhosKb,
        m.pastaKb,
        m.compartilhadaKb,
        m.livreKb,
        m.totalKb,
        m.medidoEm,
      )
  }

  medicao(agenteId: Id): FolderMeasurement | null {
    const l = this.um('SELECT * FROM housekeeping_folders WHERE agent_id = ?', agenteId)
    return l ? paraMedicao(l) : null
  }

  medicoes(workspaceId: Id): FolderMeasurement[] {
    return this.todos(
      'SELECT * FROM housekeeping_folders WHERE workspace_id = ? ORDER BY folder_kb DESC',
      workspaceId,
    ).map(paraMedicao)
  }

  esqueceMedicao(agenteId: Id) {
    this.banco.sql.query('DELETE FROM housekeeping_folders WHERE agent_id = ?').run(agenteId)
  }

  esqueceResolvidos(workspaceId: Id, antesDe: number) {
    this.banco.sql
      .query("DELETE FROM housekeeping WHERE workspace_id = ? AND state = 'resolved' AND updated_at < ?")
      .run(workspaceId, antesDe)
  }

  esqueceMedicoesSemAgente(workspaceId: Id) {
    this.banco.sql
      .query(
        'DELETE FROM housekeeping_folders WHERE workspace_id = ? AND agent_id NOT IN (SELECT id FROM agents WHERE workspace_id = ?)',
      )
      .run(workspaceId, workspaceId)
  }
}
