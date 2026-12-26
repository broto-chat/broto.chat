# The team in a file: `broto.time` version 1

broto.chat exports a workspace's team as an open JSON, and imports the same file back
(into this or another workspace). Any app can read and write this format. The types are in
`packages/types/src/teamPackage.ts`.

```json
{
  "formato": "broto.time",
  "versao": 1,
  "origem": { "app": "broto", "ref": "workspace id", "nome": "Workspace name" },
  "agentes": [
    {
      "chave": "id at the origin",
      "nome": "Lia",
      "funcao": "QA",
      "instrucoes": "Free text. Mentions of colleagues by name: @Rui.",
      "cor": "turquoise",
      "expressao": "heureux",
      "chapeu": "nenhum",
      "principal": false,
      "habilidades": ["key of a skill"]
    }
  ],
  "habilidades": [{ "chave": "id", "markdown": "---\nname: fluxo-de-pr\ndescription: ...\n---\n# Title\nSteps." }],
  "canais": [{ "chave": "id", "nome": "pr-review", "descricao": "", "agentes": [{ "chave": "agent id", "sempre": true }] }],
  "rotinas": [
    {
      "chave": "id",
      "nome": "PRs waiting for review",
      "agente": "agent key",
      "instrucao": "What to do",
      "canal": "channel key, or null for the direct chat with whoever imports",
      "quando": "*/30 * * * *",
      "em": null,
      "fuso": "America/Maceio",
      "ativa": true
    }
  ],
  "memorias": [{ "chave": "id", "agente": "agent key, or null for the whole team", "titulo": null, "texto": "...", "sempre": false }],
  "deFora": [{ "tipo": "rotina", "rotulo": "name", "motivo": "why it did not come" }]
}
```

## Fields

- **chave**: the item's id at the origin. It links items together (the routine points to the agent and the channel
  by key) and tells a new import of the same file what it already brought.
- **agentes**: `cor`, `expressao` and `chapeu` use the Broto values (`BROTO_COLORS`,
  `BROTO_EXPRESSIONS`, `BROTO_HATS`); an unknown value falls back to a random pick. `principal` marks the
  agent that coordinates the team. The AI model is not in the file.
- **canais**: `sempre: true` means the agent answers every message in the channel; otherwise, only
  when called.
- **rotinas**: `quando` is a 5-field cron, `"webhook"` or `"uma vez"` (with `em`, an ISO date and time).
  `ativa` says how it was at the origin; on import, every routine arrives turned off.
- **memorias**: with `agente`, it goes to that agent's memory; without, it becomes a brain page. With `sempre: true` (only without an agent), the page becomes a team rule and goes whole into every agent's prompt.
- **deFora**: what the origin had and the file does not bring (for the person to configure by hand).

## What never goes in the file

Vault, keys, AI accounts, app connections, machines, messages, runs, usage and audit.
Text that looks like a password or key arrives as `[oculto]` on import.

## Bundles from other apps

Other agent managers export a similar bundle (`"format": "<app>.bundle"`,
`"version": 1`, with `agents`, `skills`, `channels`, `routines`, `notes`, `todo` and `leftOut`). The
import translates this bundle to `broto.time` before the preview: `@nickname` becomes `@Name`, a schedule
rule becomes cron when it fits (hours with different minutes, like 9:00 and 14:30, do not fit), and what does not fit appears in `deFora`.
