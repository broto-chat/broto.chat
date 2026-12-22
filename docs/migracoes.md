# Database migrations: up and back

Migrations live in `packages/db/src/migracoes.ts` (the newest in `migracoesRecentes.ts`, so the big file does not grow), in plain SQL, and run when the server starts, in order, each in a transaction. The applied version is kept in `PRAGMA user_version`. Never edit a migration that has shipped: create the next one.

## Up

When opening the database, the server applies what is missing by itself. If a migration fails, the transaction rolls back and the database stays at the previous version.

## Back

Migrations only move forward (there is no "undo" in SQL). Going back means restoring the backup made before going up:

1. Stop the server.
2. Make the backup: `sqlite3 broto.db "VACUUM INTO 'broto.antes.db'"` (or copy `broto.db` with the server stopped).
3. Install the new version and open the server. It migrates by itself.
4. If something goes wrong: stop the server, go back to the previous app version and copy `broto.antes.db` over `broto.db` (delete `broto.db-wal` and `broto.db-shm`).

What was written after going up is lost on the way back. That is why the backup comes first.

## Tests

`packages/db/src/migracoes.test.ts`, which CI runs along with `bun test`:

- creates a version 1 database with made-up sample data and goes up one migration at a time, checking the counts at each step, integrity and foreign keys;
- opens an old file through `Banco` and checks that the data is still there, and that reopening reapplies nothing;
- makes the backup before going up, restores it and checks that the database comes back identical and goes up again;
- `nomesEmIngles.test.ts` fills every table, goes up to the English names, checks rows, indexes, triggers and search, comes back through the inverse migration and checks that the structure and the data are the same.

Every new migration enters these tests by itself. When it changes the meaning of an old column, adjust the exception in `confere`.

## English names (migration 74)

The map from old to new names lives in `packages/db/nomes-em-ingles.json` (tables, columns, columns that differ per table, indexes). `MIGRACAO_NOMES_EM_INGLES` is generated from it and renames in place, so no row is lost. Its inverse, `MIGRACAO_NOMES_EM_PORTUGUES` (in `migracaoNomesInversa.ts`), is not applied by the server: it exists for the round trip test (`nomesEmIngles.test.ts`) and for a manual rollback in a lab.

A database that starts at version 0 does not walk the whole chain: `base.ts` applies `ESQUEMA_EM_INGLES` (`esquemaEmIngles.ts`, the schema at migration 74) and continues from there. A test checks that this schema equals the one the chain produces. Migrations before 74 are frozen. A migration after 74 is written with the English names, goes at the end of `MIGRACOES_RECENTES` and needs no change in that file.

## Index by position

The position in the list is the migration number (the value of `PRAGMA user_version` after it). The ones not shown here have no label: read the SQL. A new migration goes at the end of `MIGRACOES_RECENTES`, and its row goes here.

| No. | What it did | Origin |
| -- | --------- | ------ |
| 20 | Rename of the main agent from "Lia" to "Seiva", only where it still used the old name | #41 |
| 21 | AI accounts; the credential lives in `segredos` (name `conta-ia:<id>`), only the trace here | #140, ADR 0028 |
| 25 | Record task and proposed skill; the raw data expires in 24 hours | #277, ADR 0031 |
| 26 | Native card in the Conversation: the server stores what it drew and what each action did | #285, ADR 0032 |
| 27 | Channels: real archiving and how each agent replies | #196 |
| 30 | Usage by model and account: the brain of each run, stored on the spot, and the price table version | #288 |
| 31 | Trace: what started the action; old events stay "not recorded" | #317 |
| 32 | Hold to approve: irreversible action, method and safe time | #199 |
| 33 | Summary on return: last visit per device and what the person dismissed | #293 |
| 34 | Server state: last backup, installed version and when it changed | #479 |
| 35 | Conversation scope: reductions per conversation and agent; `anterior` serves undo | #294 |
| 36 | Release notes seen per person | #480 |
| 37 | 2FA: the last accepted TOTP step, to reject the same code again | #577 |
| 38 | SSO: account linked to a workspace's SSO and domain proven by DNS | #688, ADR 0046 |
| 39 | Broto preferences per person, valid in all workspaces | #788 |
| 40 | The notch's "Quick conversation": one per person and workspace, found by marker and not by title | #783 |
| 41 | Appearance per agent: hat and free color, besides the color and expression that were already the agent's | #910 |
| 42 | Hat color (mascot ids: natural, graphite, blue, pink, green) and new mascot colors and faces | #917 |
| 43 | Appearance only per agent: what the person had in `broto_prefs` (hat, hat color, face, color) moves to the agents of the workspaces where they are owner and that are still at the default; then it leaves the prefs | #917 |
| 44 | The app only offers the hats none, christmas and witch: the other stored ones become none | #917 |
| 45 | When the person handed an agent's screen back, per machine and agent: the engine rereads the screen afterwards | #651 |
| 46 | The Broto follows the mascot to the letter: no per-person preferences, no free color and no hat color | |
| 47 | AI account pinned per agent; null: automatic by order | ADR 0029 |
| 48 | The person's reply to an agent's question (ask tool) | |
| 49 | Why an AI account stopped, so the screen can say (access denied, limit) | |
| 50 | Integrations: outside apps that write to channels with their own token | ADR 0057 |
| 51 | Search in workspace messages: text index that follows the table | ADR 0067 |
| 52 | Files the person sends in conversations; the content stays on disk | ADR 0068 |
| 53 | Telegram conversations: each chat linked to a person and an agent | ADR 0071 |
| 54 | Watchers: the agent comes back when something happens (a process ends, a link is called) | ADR 0080 |
| 55 | Background work: does not occupy the agent for incoming messages | ADR 0084 |
| 56 | Web Push subscriptions: one per device, tied to the person; leaves with the account | #478 |
| 57 | Work proofs on the task: screenshots, video, states and the verification output | |
| 58 | What a team import brought: tells the next one what it created and whether it changed | |
| 59 | Reactions on messages: one emoji per author and message, people and agents | |
| 60 | The webhook address secret is now stored only as a hash (the old text is replaced at the start) | |
| 61 | Scheduled messages: the person writes now and the server sends at the time, as them | |
| 62 | Extra headers of app connections: the names stay here, the values in the vault | |
| 63 | Transcribed meetings: the person's notes and summary, and the excerpts of what was said | |
| 66 | Notes, series, tasks, note versions and voice dictionary in meetings | |
| 67 | `MIGRACAO_ZELADORIA` (in `zeladoria.ts`) | |
| 68 | `MIGRACAO_PASTAS` (in `zeladoria.ts`) | |
| 69 | Pages: `sempre` column | |
| 70 | `MIGRACAO_ANEXOS` (in `anexosDaHabilidade.ts`) | |
| 71 | `MIGRACAO_VEREDITOS`: authorship and verdicts of the independent verifier per PR | #748, ADR 0156 |
| 72 | `MIGRACAO_PEDIDOS_VERIFICACAO`: verification requests broto made, one per patch-id | #748, ADR 0156 |
| 74 | `MIGRACAO_NOMES_EM_INGLES` (in `migracaoNomes.ts`): every table, column, index and trigger gets its English name (map in `packages/db/nomes-em-ingles.json`); the stored values (`'a_fazer'`, `'dormindo'`, ...) do not change | |
