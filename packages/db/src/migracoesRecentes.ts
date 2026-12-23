import { MIGRACAO_ANEXOS } from './anexosDaHabilidade'
import { MIGRACAO_NOMES_EM_INGLES } from './migracaoNomes'
import { migracaoDeValores } from './migracaoValores'
import { MIGRACAO_PASTAS, MIGRACAO_ZELADORIA } from './zeladoria'

export const MIGRACAO_VEREDITOS = `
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

export const MIGRACAO_PEDIDOS_VERIFICACAO = `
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

export const GRUPOS_MIGRADOS = [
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
] as const

export const MIGRACOES_RECENTES = [
  MIGRACAO_ZELADORIA,
  MIGRACAO_PASTAS,
  'ALTER TABLE paginas ADD COLUMN sempre INTEGER NOT NULL DEFAULT 0;',
  MIGRACAO_ANEXOS,
  MIGRACAO_VEREDITOS,
  MIGRACAO_PEDIDOS_VERIFICACAO,
  "ALTER TABLE push_inscricoes ADD COLUMN nome TEXT NOT NULL DEFAULT '';",
  MIGRACAO_NOMES_EM_INGLES,
  ...GRUPOS_MIGRADOS.map((g) => migracaoDeValores(g, 'ida')),
  'ALTER TABLE machines ADD COLUMN left_without_notice INTEGER NOT NULL DEFAULT 0;',
]
