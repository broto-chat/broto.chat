# 0013. Team brain: typed notes, per-company rules and cheap reading

- Status: accepted
- Date: 2026-12-10

## Context

The team wiki (ADR 0008) stored loose pages in Markdown, and the agent received the title of all
of them in the prompt and read a whole page when it needed to. This had two limits. First, each
company keeps different things with different rules: a real estate agency has no ADRs, a software
team does, and almost every company has something that must never be written there. Second, the
cost grows with the size of the wiki: the index in the prompt grew with every page and a read
brought the whole page.

We looked at a real knowledge base of a development team, built in Obsidian, with folders by type
(domains, business rules, decisions, incidents, debts, runbooks), a protocol of reading before
implementing and writing afterwards, and a code graph to avoid sweeping the repository. The shape
works for any company; the content does not.

## Decision

**One engine, with rules per workspace.** The wiki becomes the Brain. Each note has a type, a
one-line summary, tags, a department and a state (active, suggested, archived). The types live in
`ajustes.cerebro` and each one says its sections, who writes (the agent directly, the agent
proposes and a person approves, or only people) and how often to ask for review.

**Two models to start.** General (company, process, rule, decision, customer or partner, lesson
learned, term) and Development (architecture, domain, integration, environment, pattern, ADR, bug
or incident, technical debt, runbook). The team applies one, both or none, changes each type and
creates its own.

**User control.** A new note of an "agent proposes" type is born suggested and is not read by
agents until someone accepts it. An agent change to an active note of that type becomes a
proposal, with a reason and a line-by-line diff, and only takes effect once accepted. "Only
people" types refuse agent writes. A department note is only read by agents of that department.
Secrets (API keys, tokens, private key, password, tax ID, card) are blocked for everyone, people
and agents, and the team adds its own forbidden words.

**Cheap reading, like a graph instead of grep.** The agent's prompt carries only a compact index:
per type, the count and up to six addresses, plus the summary of pinned notes. The agent fetches
the rest:

- `buscar_cerebro` uses a text index (FTS5, accent-insensitive, title and summary weighing more
  than the body) and returns six results with a snippet, cut to the budget.
- `ler_nota` reads one section at a time; a long note comes with the table of contents of its
  sections.
- `escrever_nota` completes the type's sections, checks what must never go in and respects who
  writes.

The budget per read is a team rule (about 500, 1,500 or 3,000 tokens). The screen shows the cost of
each note, each section, the index and the whole brain.

**Health.** Broken `[[like this]]` links, expired notes, notes without a summary, nearly empty and
orphan ones show up in a dedicated view, with "still valid" to renew a note without rewriting it.

**Taking out and bringing in.** Export generates a .zip with one folder per type and a header with
type, state, summary and tags: it opens in Obsidian or goes into a git repository. Import accepts
files or a Markdown folder, uses the folder as the type when the header does not say, and leaves
out whatever has sensitive data.

## Consequences

- What the company keeps and with which rules stays with it, with no new code per department.
- The prompt cost stops growing with the number of notes; whoever pays for the read is the
  question, not the size of the brain.
- The brain lives in the broto.chat database. Syncing directly with a git repository is left for
  later; for now the path is export and import.
- The tools `ler_wiki` and `escrever_wiki` no longer exist; whoever used them now uses
  `buscar_cerebro`, `ler_nota` and `escrever_nota`.
