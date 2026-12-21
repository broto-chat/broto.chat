# 0160. Reading code with little context: search, find and read in slices

Date: 12/17/2026 · Status: accepted (the first stage; the others follow in their own ADRs)

## Context

Each agent step resends the whole context, so what a tool returns weighs on all following steps. In code, the agent had three ways to find its way: `listar_arquivos` (one folder at a time), `ler_arquivo` (the whole file, cut at 20 thousand characters with no way to read the rest) and `rodar_comando` with grep (output cut with no hint on how to narrow it). Claude Code with a machine has its own search and read tools turned off (ADR 0083), so it depended only on these.

We evaluated building a graph or an index of the project for the agent to query. The code managers and agents we studied (`docs/pesquisa/ler-codigo-com-pouco-contexto.md`) do not do that: they search the content and read by slice, with a limit and a cut warning. An index costs to build, ages with every agent edit and does not help whoever does not touch code.

## Decision

- **`buscar_no_codigo`**: searches for a text (or regular expression) in the files, like grep, and returns the file once and each finding as `line: text`, with up to 5 lines of context. Up to 100 findings by default (at most 200), a long line shown only around the finding. Filters by name (`*.ts`, `src/**/*.tsx`).
- **`achar_arquivos`**: finds files by name in all subfolders, with `*`, `**`, `{a,b}` and `[...]`. Up to 200 paths.
- **`ler_arquivo` in slices**: `de_linha` and `linhas` (up to 2,000). A file that fits the limit comes back as before; a slice says which lines they are, out of how many, and the line to continue from. The cut is always at a whole line.
- **What the search does not look at**: hidden files, `node_modules`, `dist`, `coverage`, `target`, `venv`, `__pycache__`, binaries, files above 1 MB and names that look like a key or password (`.env`, `.pem`, `id_rsa`, `credentials`, `segredos`). It does not follow links, so the shared folder only enters when it is the requested folder. It stops at the end of 20 thousand files or 10 s and says so.
- **A model pattern never locks the process**: the regular expression runs in a separate worker, stopped after 2 s per file (Bun's regex engine takes endless time on patterns like `a*a*a*a*c` and, on exponential ones, gives up silently saying it found nothing). The glob does not become a regular expression: it matches by segment, in time proportional to the pattern times the path, with up to 64 `{a,b}` alternatives.
- **Every cut says how to continue**: narrow with a folder, name or pattern; the next line to read.
- **One code** (`@broto/tipos/codigo`), used by the machine and by the folder on the server. The machine gains the orders `buscar` and `achar` and now refuses an unknown file order. A machine with an old program answers with an error, and the agent hears to use grep until it updates on reconnect.

## Consequences

- Finding a spot in the code costs a search of a few lines, not reading whole files.
- The agent reads the rest of a large file through the tool, without falling back to the terminal.
- The search is in JavaScript, without depending on ripgrep installed on the machine; it is slower in a huge repository, and the file and time limit holds the worst case.
- Next steps, each with its ADR: editing by slice (today `escrever_arquivo` rewrites the whole file), a context ceiling for local Claude Code, on-demand native tools with a fixed core, a CI check that keeps the fixed context from growing, and the agent saving how it solved something laborious.
