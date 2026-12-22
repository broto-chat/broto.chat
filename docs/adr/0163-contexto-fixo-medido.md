# 0163. The fixed context of agents is measured and does not grow by accident

Date: 12/17/2026 · Status: accepted (continues ADR 0160)

## Context

Every agent step resends the system text and the tool definitions. Measured today, an agent with access to everything carries about 7.3 KB of system and 46.5 KB of tools (76) on each step; the management ones (11.5 KB) and the task ones (8.7 KB) are the largest. Nothing prevented this from growing: each new tool or extra sentence in the system went into every execution, with nobody seeing it.

The next saving would be to leave rarely used native tools behind search, like the app ones (ADR 0041). But broto did not know which tools agents use: steps stored only the title, and events only commands. Hiding the wrong tool takes a capability away from the agent, and broto's own Claude Code already does not find a tool hidden behind search.

## Decision

- **A test measures the fixed context** of an agent with write access to everything, without memories, colleagues or apps: the bytes of the system and of the tools, per group. The numbers live in `packages/motor/contexto-fixo.json`. Growing fails; shrinking also fails, until the file is rewritten (`BROTO_GRAVAR_CONTEXTO=1`), so the change shows up in the diff and the reviewer sees it.
- **Each step stores the name of the tool** it called (`Passo.ferramenta`). With a few weeks of this, deciding what stays always loaded and what stays on demand becomes a query, not a guess.

## Consequences

- A new tool or a bigger text in the system requires updating the file in the same PR.
- The measurement leaves out what depends on the agent (memories, colleagues, instructions, apps) and what the provider adds.
- On-demand native tools are left for their own ADR, with the usage numbers.
