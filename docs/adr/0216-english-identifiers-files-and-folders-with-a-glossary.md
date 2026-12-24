# 0216. Identifiers, files and folders in English, renamed by the compiler with a versioned glossary

- Status: accepted
- Date: 2026-12-23
- Related: 0199 (English as the project language), 0202 (English route paths), 0203 (English stored values)

## Context

After the UI, the server, the database and the API surface went English (0199, 0202, 0203), the names
inside the code were still Portuguese: about 8,700 declared symbols (functions, classes, constants,
types, interfaces, parameters, methods) and about 600 files and folders in `packages/*`. A regex
rename would break things the compiler cannot see, and the work is too large to do by hand.

## Decision

1. **The TypeScript language service does the rename.** `scripts/rename-identifiers.ts` builds one
   program per workspace (every `apps/*` and `packages/*` tsconfig, tests and scripts included) and
   asks `findRenameLocations` for every declared symbol. The same symbol is renamed in every file that
   uses it; names that would collide in any scope where they are used, that would shadow a global or
   that collide with another export of the package are not renamed and are listed instead.
2. **One versioned glossary.** `scripts/glossario-pt-en.json` maps Portuguese words to English, by
   word, applied per camelCase / PascalCase / CONSTANT_CASE token. A word can be a verb (`v:`), an
   adjective (`a:`) or a preposition (`p:`), which drives the English order (`nomeDoAgente` becomes
   `agentName`, `ModeloVoz` becomes `VoiceModel`, `criaAgente` becomes `createAgent`). Names the rules
   get wrong are fixed in the `identificadores` table, globally or per file (`file#name`).
3. **Properties are not renamed in this layer.** A property of an object, interface or zod schema can
   travel in an HTTP body, in JSON stored in the database, in a webhook, MCP or SCIM payload or be read
   by SQL, and a rename there only shows up at run time. When a rename would touch a property (for
   example a shorthand `{ agente }`), the property keeps its name (`{ agente: agent }`); destructured
   shorthand bindings stay as they are. Fields get their own pass with dual reading.
4. **Files and folders by `git mv`**, with a map. Relative specifiers, `package.json` `exports`,
   `@broto/<package>/<subpath>` imports, and the paths cited in `broto.*.json`, scripts and live docs
   are rewritten from the same map. ADRs are history and are not rewritten.
5. **One PR per package**, in the order `tipos`, `db`, `config`/`tokens`/`mascote`, `motor`, then the
   folder and npm package names (`tipos` to `types`, `motor` to `engine`, `mascote` to `mascot`). Each
   PR compiles, passes the tests and the contract, and merges before the next. The script reruns on the
   new `main` when a rebase conflicts.
6. **The name maps are versioned** in `docs/renames/`: `identifiers-<package>.json` (module-level
   symbols, old to new) and `arquivos-<package>.json` (files and folders).
