# 0199. English is the language of the project

- Status: accepted
- Date: 2026-12-21
- Related: 0087 (project contract), 0189 (database by domain), 0195 (mobile app)

## Context

broto.chat is written in Brazilian Portuguese end to end: interface text, agent prompts, 193 ADRs,
docs, code identifiers, file names, 318 API routes and the database schema (`agentes`, `caixas`,
`conversas`, `mensagens`...). That blocks a global product: contributors and users outside Brazil
cannot read the code, the docs or the screens.

## Decision

1. **English is the default and the source language** of everything: interface, agent prompts,
   documents, ADRs, commits, code identifiers, file names, API routes, database objects, config keys
   and environment variables. `AGENTS.md` no longer asks for Portuguese.
2. **The interface uses i18n with English as the default locale.** Strings live in locale catalogs,
   not in components. The current Portuguese text becomes the `pt-BR` catalog, so Brazilian users
   lose nothing. Settings get a language selector (English, Português) that defaults to the system
   language and falls back to English; the existing Portuguese text is reused as is, not retranslated. The brand voice rules (short, direct, no em dash) apply in every locale.
3. **Nothing breaks for existing installs.** Database tables and columns are renamed by migrations
   that keep the data. API routes get the English name and the old Portuguese path stays as an alias
   for two releases. Config files and keys that users own (`broto.json`, `broto.catraca.json`) are
   read under both names until the old one is dropped. Persisted event and tool names the agents
   already stored are mapped on read.
4. **Names that are the brand stay.** The product name, the mascot and the agent first names (Lia,
   Tutu, Max, Seiva) are proper nouns and do not change.
5. **ADRs are never deleted** (ADR 0001), so the old ones are translated in place, keeping number,
   date and status. New ADRs are written in English with an English slug.

## How we get there

Small pull requests, each merged before the next (one package or one theme at a time), always with
`bun run verificar --portoes` green:

1. This decision and the `AGENTS.md` rule.
2. i18n foundation (catalog loader, `en` and `pt-BR`, locale detection, a rule that refuses a
   literal string in a component) for web, then mobile, desktop and the server's user-facing messages.
3. Interface strings moved to the catalogs, screen by screen, in English.
4. Agent prompts and tool descriptions.
5. Docs and ADRs.
6. Code: `packages/tipos`, `db`, `motor`, `server`, `web`, `mobile`, `desktop`, `maquina`, `scripts`,
   with the renames done by script so history stays reviewable.
7. Database migrations and API route aliases, then removal of the aliases.

Until step 6 ends, identifiers inside a package stay consistent with each other; new code is written
in English.

## Consequences

- A long migration with many mechanical diffs, which is why it is split and scripted.
- Brazilian users keep Portuguese through the `pt-BR` catalog.
- Several worktrees are open on Portuguese names today, so every renaming PR is merged quickly to
  keep conflicts small.
