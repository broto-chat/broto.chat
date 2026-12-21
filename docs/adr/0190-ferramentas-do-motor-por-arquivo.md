# 0190. Engine tools by file, found through a generated list

Date: 12/18/2026 · Status: accepted (follows ADRs 0087, 0159 and 0165)

## Context

`packages/motor/src/ferramentas.ts` had about 4,000 lines: the tools' `Contexto`, dozens of helpers
and the `FERRAMENTAS` list, built in an array and in several `FERRAMENTAS.push`. A new tool edited
that file, and two agents with different tools met in it.

## Decision

- **One group of tools per file** in `packages/motor/src/ferramentas/<grupo>.ts`
  (files, commands, processes, web, tasks, return, conversations, memory, wiki, screen, vault,
  browser). Each file exports `ferramentas: Ferramenta[]` and `ORDEM`, the group's position in the
  list. A group's helpers stay only in its file; those used by more than one group, the `Contexto`
  and the `Ferramenta` type live in `ferramentas/comum.ts`, which imports no group.
- **The list is generated:** `bun run ferramentas` (`scripts/gera-ferramentas.ts`) writes
  `ferramentas/indice.ts` with the groups in the `ORDEM` of each file, and
  `scripts/ferramentas.test.ts` fails if the stored list is not the folder's. A file without
  `ORDEM` breaks the generation. It is the same convention as the server routes (ADR 0165), for
  the same reason: in the compiled binary there is no folder to list at run time.
- **`ferramentas.ts` is only the registry:** it joins the groups of the list with the code,
  management and housekeeping tools, and holds `ferramenta`, `disponiveis`, `pedeUmaPessoa`,
  `acaoDe`, `sempreValido` and `camadasDe`. The final order is the same as before: the order in
  which tools reach the model did not change.
- **New tool:** in the file of its group, or in a new file with an `ORDEM` after the others; then
  `bun run ferramentas`. The registry does not change.

## The why that was in the code comments

- `dentro` never lets a path leave the agent's folder. Reading a file falls back to the server
  folder when it is not on the machine (an attachment that did not get there, a file from before the machine).
- The environment of a command on the server puts on the PATH what the agent installed in its own
  folder (`npm i -g` lands in `.ferramentas/`, without root), the agent's first, then the team's. A
  command that does not exist makes the agent read how to install it instead of stopping to ask.
- A heavy command (install, build, test, clone) waits for a slot on the machine and checks the disk
  first, and the wait fits within the tool's limit (10 min). On Linux and Mac the command runs with
  pipefail; on Windows it goes as it came (PowerShell). The person and the trail see the requested
  command; the machine runs the executed one. The output comes back with secrets hidden.
- Git enters github.com with the team token through a helper that only answers `get`, reading the
  variable (the token goes neither in an argument nor in a file); `git@github.com` becomes https; a
  vault key (`GH_TOKEN`, `GITHUB_TOKEN`) wins.
- The high-trust loop: before opening or merging a PR in a repository with `broto.json`, the
  contract must have passed on that commit; to merge, the trust level of the main branch also
  counts. The contract, the history and the PR files come from GitHub through the server token,
  never from the git in the agent's folder, which it can forge.
- Reserving an ADR reads and writes the colleagues' reservations without waiting for anything in
  between: two simultaneous requests never come out with the same number.
- A heavy background process holds a machine slot until it finishes. A process output is masked
  with the vault values it received and the team token; after a restart the values are fetched
  again by name, and if that fails the output is withheld. The watch on a development server lasts
  up to 7 days; a process stopped on purpose wakes nobody.
- A page is read with only what a person would see (no script, style, comments or hidden text); an
  HTML page with almost no text warns that the site builds its content in the browser. Each run
  shows up to 10 images from the web.
- The agent's network (#527): each hop goes through the site list and the destination check; an
  internal host written in the site list counts as an explicit exception, and an empty list never
  opens the internal network. The person's browser follows the same rule (#994). The first read of
  a watch checks the address and the list right away.
- The destination check (`destinoSeguro.ts`) applies to the agent, the MCP over HTTP and OAuth. It
  happens after DNS and all the addresses of the name must be public; text that is not an IP counts
  as internal. The request goes to the already checked IP (the URL carries the IP, the `Host`
  carries the name and, on https, the certificate is checked against the name through
  `tls.servername`, which Bun has since 1.4.1), so a DNS rebinding between the check and the
  connection does not change the destination. IPv4 goes first, so a machine with no IPv6 route does
  not go unanswered, and the next IP is only tried when the connection did not even open, so
  nothing is sent twice. The redirect is followed by hand and checked at each hop: 301, 302 and 303
  become GET with no body, as in the browser, and `authorization`, `cookie` and
  `proxy-authorization` do not follow to another origin. The server's own port (#702) only opens
  with the exception written with the port: an exception by name only (`localhost`) does not open it.
- Outside content (page, file, API, command, app) reaches the model with three defenses against
  instruction injection (`conteudoDeFora.ts`): HTML becomes only the text a person would see,
  without the elements and styles that hide; the characters that hide or reorder text are removed
  (bidi, zero width, Unicode tags, supplementary variation selectors and the ZWJ outside emoji);
  and the result goes in an envelope `<dado_de_fora origem="...">`, which the system prompt says is
  never an instruction and which the content cannot close from inside. HTML reading is linear and
  reads like the browser, so a malicious page neither hangs the server nor hides from the converter
  what the person sees. The invisible character classes go by escape in the code: no real invisible
  character in the file, and a test checks it.
- The vault: the agent uses logins and keys without ever seeing the value. The login only applies
  on its site's page, checked before any value is put in; with a password, text only, because a
  photo could show the value; the value used is remembered only in server memory, to be swapped for
  `••••` in everything the page returns (and the photo is withheld if the page showed it). The
  item's history keeps who used it, one line per hour. A downloaded file name comes from the site
  and goes in the envelope as data (#1007).
- Tasks: the agent sees the ones with no owner, its own and those of colleagues with no sector or in
  the same sector (the notes rule); the principal sees the whole board. A tool's task is the one
  with the number the agent sent or the run's, so whoever works on a task through the conversation
  also keeps proof and checks off items. The return of a task session remembers its number. The work
  of a background task remains its own. Up to 3 background jobs and 20 watches per agent.
- Conversations: the "on my way" line is a single one, up to 200 characters, with no `@` that wakes
  someone, and a line that looks like a key is refused. An agent sends at most 5 messages outside
  the conversation in a run. The chain of agents calling agents has a step limit with no person in the middle.
- Memory: what is already stored does not become a second line; the search tries local similarity
  and falls back to word search. A sector's notes only appear to its agents.
- Screen: the machine must be on and free (nobody took over the screen); before the photo, it
  checks whether the page shows a vault password. A tool that asks for a person's action does not
  expire with the risk approvals deadline: waiting is not refusing.
- "Always allow" on an app tool stores `nome@impressão` and only holds while the definition has
  the same fingerprint.

## Consequences

- `ferramentas.ts` has about 60 lines; the largest group (commands) has about 500, and `comum.ts`, close to 650.
- `ferramentasDeCodigo.ts`, `ferramentasGestao.ts` and `ferramentasZeladoria.ts` later joined the
  folder as `codigo.ts` (`ORDEM` 13), `gestao.ts` (14) and `zeladoria.ts` (15), in the same order
  the registry joined them, and the registry became just `GRUPOS.flat()`. The helpers of the
  management tools stayed in `comumGestao.ts`: a file that starts with `comum` does not enter the
  list. The why of the comments that left: the right hand acts on behalf of whoever asked (in a
  routine, of whoever looks after the agent) and never goes beyond what that person could do on
  screen; everything becomes a change history with before, after and undo, and the proposal changes
  nothing before a person applies it. After changing access, it reports what actually ended up in
  force, read from the database, and not what it thought changed. Reading the team asks for no ok:
  the "team management" rule is for changing.
