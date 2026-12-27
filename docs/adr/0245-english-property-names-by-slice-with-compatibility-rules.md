# 0245. Property and field names in English, by slice, with the compatibility rules for each kind

- Status: accepted
- Date: 2026-12-27
- Related: 0199 (English as the project language), 0203 (English stored values with dual input), 0216 (identifiers renamed by the compiler), 0243 (English page routes), 0244 (contract files and keys)

## Context

ADR 0216 renamed declared symbols and left properties alone, because a property can travel in an
HTTP body, in JSON stored in the database, in a webhook, MCP or SCIM payload or be read by SQL, and
a rename there only shows up at run time. About 3,400 distinct Portuguese property names are left
(`nome`, `tipo`, `texto`, `estado`, `agenteId`, `criadoEm`...), in about 80,000 places. They are not
all the same kind of name, and the compiler can only vouch for some of them.

## Decision

1. **Properties are renamed by kind, one kind per PR, each merged before the next.** The kind
   decides what compatibility the rename needs:

   | Kind | Where it lives | Rule |
   | --- | --- | --- |
   | React component props | `apps/web`, `apps/mobile`, `.tsx` | Compiler only. Never serialized. Done first. |
   | Internal object types | one package, never parsed or stringified | Compiler only, after a check that no JSON, SQL or string key reaches it. |
   | API request bodies and queries | zod schemas in `packages/types`, routes | Both names accepted by one normalizer before validation (zod `preprocess`), the English one wins. |
   | API responses | route results, `packages/types` | English names emitted. For fields read by the mobile and desktop apps already shipped (they are not updated with the server) the old name is emitted next to the new one, marked in this ADR and removed after two versions. The web and new clients read the new name and fall back to the old one. |
   | JSON stored in the database (events, changes, message parts, agent config, workspace settings, proposals, runs, `watchers.target`) | `packages/db`, `packages/engine` | Dual reading in the reader and a data migration that rewrites the rows, with its inverse so the migration round trip test passes, listed in `packages/db/english-values.json`. |
   | Webhook, MCP, SCIM payloads facing other systems | `apps/server` | Standard and third-party fields are never renamed (SCIM `userName`, `emails`, MCP protocol fields, provider APIs). Only our own envelope fields move, with the same dual rules as the API. |
   | Audit event names, machine and notch wire protocol shared with Swift, i18n catalog keys, brand names | | Out of scope here. |

2. **The compiler does the rename, a curated table decides the name.** `scripts/rename-properties.ts`
   uses the same language service as `scripts/rename-identifiers.ts`. A property declaration is
   renamed with `findRenameLocations`, so every use follows: JSX attributes, accesses, object
   literals, and destructuring. A shorthand `{ agente }` becomes `{ agent: agente }`, and then the
   local binding is renamed too when nothing in scope has the new name, and `agent: agent` is
   written back as `agent`. A property is refused when a rename would leave the scope that was asked
   for, collide with a member of the same type or overlap another rename.
3. **Names come from `scripts/glossary-properties.json`, not from the identifier glossary alone.**
   The identifier glossary is right for nouns but gives poor property names for verbs and flags
   (`muda` would be `change`, `abre` would be `doOpen`, `papel` would be `role`). The table holds:
   `callbacks` (a function typed prop that was a bare verb becomes `onVerb`), `overrides` (a fixed name
   for any other declaration) and `skip` (names with no safe English name yet, listed instead of
   guessed). `role` is never used as a component prop: Biome treats a `role` attribute as ARIA, so
   `papel` is `kind` and `cargo` is `memberRole`.
4. **Slice 1, component props, changes no wire format.** 313 props of function components in
   `apps/web` and `apps/mobile` (about 5,600 places, 2,800 of them destructured bindings that now use
   the English local name). A prop is collected only from the first parameter type of a function
   named in PascalCase that renders JSX. Interfaces of data that happen to sit next to a component are
   not touched.

## What slice 1 left, and why

- 12 props with no clear English name (`comoFizAberto`, `daReuniao`, `decidiu`, `entra`, `ligacao`,
  `ponto`, `preso`, `publico`, `reentra`, `so`, `textoHerdar`, `usa`) and two that collide with an
  existing member (`edita`, `aoEditar` against `onEdit` in `Chat.tsx`).
- Props typed through an intersection or an imported data type (`ProfileIcon` keeps `tamanho`,
  `SkillReading` takes the API shape): they are data shaped, so they move with the API slice.
- Every property that crosses a boundary in the table above. The next slices go in this order:
  `packages/types` (schemas with the request normalizer), `packages/db` and `packages/engine`
  (stored JSON with migration), `apps/server` (responses with the old names alongside for the shipped
  mobile and desktop), then `apps/web`, `apps/mobile`, `apps/desktop`, `apps/machine` for the readers.
- Files changed by the draft pull requests held for review (#1334, #1335, #1338) are left for a last
  slice after they merge.

## Consequences

- Nothing a user, a customer or another system sends or receives changes in slice 1.
- The old names stay greppable only in the files that are still waiting for their slice.
- Each later slice carries its own normalizer or migration and says so in its own pull request; the
  response fields that keep the old name alongside the new one are removed two versions after they
  are added.
