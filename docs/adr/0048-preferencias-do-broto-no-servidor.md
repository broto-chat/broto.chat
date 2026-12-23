# 0048. Broto preferences live on the server, per person

- Status: superseded by 0052
- Date: 2026-12-12
- Task: #788 (plan in #786)

## Context

Broto appears in three places: in the web app, in Electron and in the Mac notch. The person chooses size,
whether the eyes follow the mouse, how much it reacts, hat, face and color. Storing this in each place would make
the three drift apart.

## Decision

- The server is the single source. One row per person (table `broto_prefs`), valid in all
  of their workspaces, not per workspace.
- `GET /api/broto/prefs` and `PUT /api/broto/prefs` (login required). Format `broto:prefs:v1`:
  `{ tamanho, olhosSeguem, reacoes, chapeu, rosto, cor }`. The PUT replaces everything and refuses unknown fields
  or ones outside the format (400).
- Closed values: `tamanho` pequeno|medio|grande, `reacoes` todas|poucas|nenhuma. `chapeu`, `rosto` and
  `cor` are catalog ids (`[a-z0-9-]`, up to 32) and `cor` also accepts `#rrggbb`. The server does not
  store the catalog (`reacoes.js`, ESM without DOM, shared between app and notch); it only checks the format,
  so the catalog can grow without changing the server. An id the client does not know falls back to the client default.
- When saving, the server notifies through SSE (`broto-prefs`, with the person and the preferences) in all
  of their workspaces. The filter delivers the notice only to the person themself.
- Without network, each client uses the last local copy and the default.

## Consequences

- Changing in the app preview changes the notch right away.
- A person only sees their own preferences; no data from another person passes through the notice.
- A new field becomes `v2` and a migration on the server.

## Update (#917): appearance only per agent

Hat, hat color, face and color stop being a person's preference and become the agent's. The migration takes what the person had in `broto_prefs` to the agents still on default in the workspaces where they are owner (a migrated global hat goes to all those agents); whoever is not owner loses the old choice; palette color, `automatico` and face outside the mascot ids (`EXPRESSOES_BROTO`) do not migrate.

### Hats offered (#917, 12/13)

The app offers only `nenhum`, `natal` and `bruxa`. `bone`, `gorro`, `cartola`, `palha` and `festa` exist in the mascot code, but not for real: they leave the list (`CHAPEUS_BROTO_FORA` in `packages/tipos`, only for `scripts/confere-mascote.ts` to compare). A migration takes any agent with one of those hats to `nenhum`, with the hat color at `natural` (the `chapeu_cor` column was removed later, in #494). The 12/31 season stops giving `festa`.

## Update: what remains of this decision (2026-12-21)

Nothing of the decision above is still in the code. ADR 0052 (#494) removed `GET` and `PUT /api/broto/prefs`, the `broto-prefs` notice, `reacoes.js` and the `broto_prefs` table (the migration runs `DROP TABLE broto_prefs`, along with the agents' `cor_livre` and `chapeu_cor` columns). Appearance belongs only to the agent: color (the mascot's 13) and hat, and the face is automatic.

In the hats section above, `CHAPEUS_BROTO_FORA` never existed in the code. What holds is `CHAPEUS_BROTO` (`nenhum`, `natal`, `bruxa`, in `packages/tipos/src/aparencia.ts`), and `scripts/confere-mascote.ts` checks that it is a subset of the mascot's hats. The migration to `nenhum` and the end of `festa` on 12/31 still hold.
