# 0177. Team rules always in context

- Status: accepted
- Date: 2026-12-17
- Related: 0099 (bringing and taking the team), 0108 (bringing agents from Claude Code)

## Context

A team coming from Claude Code has a `CLAUDE.md` with rules that apply in every session: commit
format, timezone of dates, what never goes into logs, production read-only. Here it became an ordinary
brain page. The prompt shows only the address of the notes and the summary of the pinned ones (up to
5), and whoever has no access to the brain does not even see that. The rules did not reach the agent.

## Decision

1. **"Always" note.** A brain note can be marked as a team rule (`sempre`). The whole title and body go
   into the prompt of every agent that sees it through the sector, even without access to the brain,
   before the agent's own instructions.
2. **Cap of 16 thousand characters in total** (about 4 thousand tokens). The ones for the whole team
   go in first, then the sector's, oldest first. What goes over the cap goes only by address, and the
   note warns on screen that it did not fit.
3. **Only people mark and change.** An agent's `escrever_nota` on an "always" note becomes a proposal,
   which a person accepts or discards, for any note type.
4. **The imported `CLAUDE.md` arrives as a rule.** The `broto.time` package gains `sempre` in the
   team's memories, and the Claude Code import turns it on. In the brain markdown, it goes as
   `always: true`.

## Consequences

- The team's cross-cutting rules apply on every run, without the agent needing to look them up.
- Each rule costs context on every run of every agent: the cap limits the spending, and brain health
  now counts the rules in the fixed cost.
