# 0244. Contract files and keys in English, with the old names still read

- Status: accepted
- Date: 2026-12-27
- Related: 0199 (English as the project language), 0087 (project contract), 0157 (folder structure), 0158 (measured performance)

## Context

The project contract is a set of files that customers keep in their own repositories: `broto.json`,
the ratchet (`broto.catraca.json`), the performance ratchet (`broto.desempenho.json`) and, here, the
folder ratchet (`broto.fronteiras.json`). Their keys (`portoes`, `regras`, `padrao`, `exemplos`,
`casa`...), the rule ids (`sem-any`, `timer-zero`...) and the file names were Portuguese. ADR 0199
says config keys and files that users own are read under both names until the old one is dropped.

## Decision

1. **English keys and file names are canonical, written by every writer.**

   | Old | New |
   | --- | --- |
   | `versao`, `portoes`, `regras` | `version`, `gates`, `rules` |
   | gate `nome`, `comando`, `segundos` | `name`, `command`, `seconds` |
   | rule `padrao`, `tipo`, `limite`, `arquivos`, `mensagem`, `exemplos` | `pattern`, `type`, `limit`, `files`, `message`, `examples` |
   | rule type `conteudo`, `arquivo`, `linhas` | `content`, `file`, `lines` |
   | examples `casa`, `naoCasa` | `matches`, `nonMatches` |
   | `catraca`, `mapa`, `desempenho` | `ratchet`, `map`, `performance` |
   | `provas`: `construir`, `iniciar`, `endereco`, `funcoes`, `antesDeAbrir` | `proofs`: `build`, `start`, `address`, `functions`, `beforeOpening` |
   | address placeholder `{rota}` | `{route}` |
   | `confianca.nivel` | `confidence.level` |
   | `ambiente.preparar` with `nome`, `confere`, `instala` | `environment.prepare` with `name`, `check`, `install` |
   | performance `rodadas`, `abertura`, `conversaLonga`, `medidas`, `ambientes` | `rounds`, `opening`, `longConversation`, `measures`, `environments` |
   | `abertura.rota`, `pronta`; `conversaLonga.campo`, `teclas`; `bundle.construir`, `pasta` | `route`, `ready`; `field`, `keys`; `build`, `folder` |
   | measure `referencia`, `folga`; environment `aviso` | `reference`, `slack`; `warning` |
   | measure ids `abertura-ms`, `digitacao-ms`, `memoria-js-bytes` | `opening-ms`, `typing-ms`, `js-memory-bytes` |
   | pilot target `papel`, `nome`, `rotulo`, `acao`, `texto` | `role`, `name`, `label`, `action`, `text` |
   | `broto.catraca.json`, `broto.desempenho.json`, `broto.fronteiras.json` | `broto.ratchet.json`, `broto.performance.json`, `broto.boundaries.json` |

   Rule ids that were Portuguese are English (`sem-any` is `no-any`, `timer-zero` is `zero-timer`,
   `arquivo-grande` is `large-file`...); the full list is `RULE_ID_ALIASES` in
   `packages/types/src/contractLegacy.ts`.
2. **One normalizer at the read point.** `normalizeContract`, `normalizePerformance`,
   `normalizeRatchet` and `normalizeMap` (same file) turn the old keys, values, measure ids and rule
   ids into the new ones before validation. When both spellings are present the English one wins.
   Everything after the validator, in the engine, the `broto` CLI, the server, the web and the
   scripts, only sees English names. A file written with the old keys keeps passing.
3. **File names fall back.** Where the contract does not name a path, the reader tries the new
   name and then the old one (`ratchetCandidates`, `performanceCandidates`, and the folder ratchet
   in `scripts/boundaries.ts`). A writer writes to the file that was read, so a project that still
   has `broto.catraca.json` keeps one ratchet and never two; a project with neither gets the new
   name. The files the agent may not edit as a trust boundary list both names.
4. **Old rule ids are still matched.** `bun run verificar --adotar sem-any` adopts `no-any`; a
   ratchet saved under the old id is read as the new one and is rewritten with the new id on the
   next write. A rule id the project made up is never changed.
5. **Messages that were Portuguese are English**: the rule report, the environment script output,
   the gate called `environment`, the proof errors.
6. **Left as is on purpose.** The arguments of the `add_rule` tool (`padrao`, `arquivos`...) are
   part of what agents already call and are mapped inside the tool. The function map
   (`docs/mapa-de-funcoes.json`: `funcoes`, `pilotagem`, steps `clicar`, `digitar`...) keeps its own
   keys, except its targets, which are read in both spellings because they share the type with the
   performance file.

## Consequences

- Customers change nothing. Their next `--descer`, `--adotar` or `add_rule` rewrites their files
  with the new keys, and they can rename the files whenever they want.
- An older `broto` or server version reading a file written by a newer one sees English keys and
  does not know them; ratchets are written by the same version that checks them, so this only
  matters when the two versions share a repository.
- The old names can be dropped, with the normalizer, in a later release.
