import { FOLDER_MIGRATION, HOUSEKEEPING_MIGRATION } from './housekeeping'
import { ENGLISH_NAME_MIGRATION } from './nameMigration'
import { SERVER_OWNER_MIGRATION } from './serverOwnerMigration'
import { ATTACHMENT_MIGRATION } from './skillAttachments'
import { valueMigration } from './valueMigration'

export const VERDICT_MIGRATION = `
  CREATE TABLE pr_autoria (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    repositorio TEXT NOT NULL,
    onde TEXT NOT NULL,
    agente_id TEXT NOT NULL,
    papel TEXT NOT NULL,
    numero INTEGER,
    primeiro_em INTEGER NOT NULL,
    ultimo_em INTEGER NOT NULL,
    PRIMARY KEY (repositorio, onde, agente_id, papel, workspace_id)
  );
  CREATE INDEX pr_autoria_ws ON pr_autoria (workspace_id, ultimo_em DESC);
  CREATE TABLE pr_vereditos (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    repositorio TEXT NOT NULL,
    numero INTEGER NOT NULL,
    ramo TEXT NOT NULL DEFAULT '',
    patch_id TEXT NOT NULL,
    sha TEXT NOT NULL,
    verificador_id TEXT NOT NULL,
    verificador TEXT NOT NULL,
    aprovado INTEGER NOT NULL,
    motivo TEXT NOT NULL,
    auditoria TEXT NOT NULL DEFAULT '',
    prova TEXT NOT NULL DEFAULT '',
    em INTEGER NOT NULL,
    vale_ate INTEGER NOT NULL
  );
  CREATE INDEX pr_vereditos_patch ON pr_vereditos (workspace_id, repositorio, patch_id, em);
  CREATE INDEX pr_vereditos_ws ON pr_vereditos (workspace_id, em DESC);
`

export const CHECK_REQUEST_MIGRATION = `
  CREATE TABLE pr_pedidos_verificacao (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    repositorio TEXT NOT NULL,
    numero INTEGER NOT NULL,
    ramo TEXT NOT NULL DEFAULT '',
    patch_id TEXT NOT NULL,
    autor_id TEXT NOT NULL,
    verificador_id TEXT,
    tarefa_id TEXT,
    pessoa_id TEXT,
    origem_conversa_id TEXT,
    origem_tarefa_id TEXT,
    estado TEXT NOT NULL,
    criado_em INTEGER NOT NULL,
    atualizado_em INTEGER NOT NULL,
    UNIQUE (workspace_id, repositorio, patch_id)
  );
  CREATE INDEX pr_pedidos_pr ON pr_pedidos_verificacao (workspace_id, repositorio, numero);
  CREATE INDEX pr_pedidos_ws ON pr_pedidos_verificacao (workspace_id, atualizado_em DESC);
`

export const MIGRATED_GROUPS = [
  'tasks',
  'routines',
  'knowledge',
  'meetings',
  'housekeeping',
  'events',
  'connections',
  'approvals',
  'runs',
  'agents',
  'conversations',
  'roles',
  'models',
  'access',
  'data',
  'watcher',
  'tools-files',
  'tools-commands',
  'tools-web',
  'tools-tasks',
  'tools-conversations',
  'tools-memory',
  'tools-computer',
  'tools-vault',
  'tools-management',
  'tools-housekeeping',
] as const

export const LEFT_WITHOUT_NOTICE_MIGRATION =
  'ALTER TABLE machines ADD COLUMN left_without_notice INTEGER NOT NULL DEFAULT 0;'

export const BRAIN_FINDING_KEY_MIGRATION = `UPDATE housekeeping SET state = 'resolved'
    WHERE "key" = 'cerebro'
      AND workspace_id IN (SELECT workspace_id FROM housekeeping WHERE "key" = 'brain');
  UPDATE OR IGNORE housekeeping SET "key" = 'brain' WHERE "key" = 'cerebro';`

export const AI_ACCOUNT_WINDOWS_MIGRATION = `
  CREATE TABLE ai_account_windows (
    account_id TEXT NOT NULL REFERENCES ai_accounts(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    percent INTEGER NOT NULL,
    resets_at INTEGER,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (account_id, kind)
  );
`

export const DEPARTED_MEMBERS_MIGRATION = `
  CREATE TABLE departed_members (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    departed_at INTEGER NOT NULL,
    PRIMARY KEY (workspace_id, email)
  );
`

export const STOPPED_AUTOMATIONS_MIGRATION = `
  ALTER TABLE routines ADD COLUMN stopped_at INTEGER;
  ALTER TABLE watchers ADD COLUMN stopped_at INTEGER;
`

export const RUN_DONE_MIGRATION = `CREATE TABLE IF NOT EXISTS run_done (
    run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    "key" TEXT NOT NULL,
    ref TEXT NOT NULL,
    PRIMARY KEY (run_id, "key")
  );`

export const ADDRESS_OWNER_MIGRATION = 'ALTER TABLE routines ADD COLUMN token_by TEXT;'

export const PUSH_SESSION_MIGRATION = 'ALTER TABLE push_subscriptions ADD COLUMN session_hash TEXT;'

export const ITEM_AUTHOR_MIGRATION = `
  ALTER TABLE memories ADD COLUMN created_by TEXT;
  ALTER TABLE routines ADD COLUMN created_by TEXT;
`

export const RECENT_MIGRATIONS = [
  HOUSEKEEPING_MIGRATION,
  FOLDER_MIGRATION,
  'ALTER TABLE paginas ADD COLUMN sempre INTEGER NOT NULL DEFAULT 0;',
  ATTACHMENT_MIGRATION,
  VERDICT_MIGRATION,
  CHECK_REQUEST_MIGRATION,
  "ALTER TABLE push_inscricoes ADD COLUMN nome TEXT NOT NULL DEFAULT '';",
  ENGLISH_NAME_MIGRATION,
  valueMigration('tasks', 'ida'),
  valueMigration('routines', 'ida'),
  valueMigration('knowledge', 'ida'),
  valueMigration('meetings', 'ida'),
  valueMigration('housekeeping', 'ida'),
  valueMigration('events', 'ida'),
  valueMigration('connections', 'ida'),
  valueMigration('approvals', 'ida'),
  valueMigration('runs', 'ida'),
  LEFT_WITHOUT_NOTICE_MIGRATION,
  valueMigration('agents', 'ida'),
  valueMigration('conversations', 'ida'),
  valueMigration('roles', 'ida'),
  valueMigration('models', 'ida'),
  `ALTER TABLE runs ADD COLUMN outside_origin INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE inbound_events ADD COLUMN outside_origin INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE routines ADD COLUMN trusted_source INTEGER NOT NULL DEFAULT 0;`,
  'ALTER TABLE skills ADD COLUMN source_repo TEXT; ALTER TABLE skills ADD COLUMN source_path TEXT; ALTER TABLE skills ADD COLUMN source_commit TEXT;',
  BRAIN_FINDING_KEY_MIGRATION,
  SERVER_OWNER_MIGRATION,
  'ALTER TABLE routines ADD COLUMN limited_to TEXT;',
  AI_ACCOUNT_WINDOWS_MIGRATION,
  DEPARTED_MEMBERS_MIGRATION,
  STOPPED_AUTOMATIONS_MIGRATION,
  RUN_DONE_MIGRATION,
  ADDRESS_OWNER_MIGRATION,
  PUSH_SESSION_MIGRATION,
  valueMigration('access', 'ida'),
  valueMigration('data', 'ida'),
  valueMigration('watcher', 'ida'),
  'ALTER TABLE runs ADD COLUMN account_failure TEXT;',
  valueMigration('tools-files', 'ida'),
  valueMigration('tools-commands', 'ida'),
  valueMigration('tools-web', 'ida'),
  valueMigration('tools-tasks', 'ida'),
  valueMigration('tools-conversations', 'ida'),
  valueMigration('tools-memory', 'ida'),
  valueMigration('tools-computer', 'ida'),
  ITEM_AUTHOR_MIGRATION,
  valueMigration('tools-vault', 'ida'),
  valueMigration('tools-management', 'ida'),
  valueMigration('tools-housekeeping', 'ida'),
]
