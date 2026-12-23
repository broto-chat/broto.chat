# 0108. Bringing in Claude Code agents

- Status: accepted
- Date: 2026-12-15
- Related: 0099 (bringing and taking the team), 0101 (skills from a GitHub link)

## Context

Whoever develops with Claude Code usually has, in the repository itself, subagents in
`.claude/agents/*.md`, skills in `.claude/skills/*/SKILL.md`, slash commands in
`.claude/commands/*.md` and a `CLAUDE.md` with the project rules. That is the team this person has
already built. To try Broto, they would have to recreate each one by hand.

## Decision

1. **The project becomes a team package.** `pacoteDoClaudeCode` (in `packages/tipos`, pure) builds a
   `broto.time` version 1: a subagent becomes an agent (name from the frontmatter, `description` as
   the role, body as the instructions), a skill becomes a skill, a slash command becomes a skill with
   the same name (`$ARGUMENTS` becomes "what the person asked"), and the root `CLAUDE.md` becomes a
   page of the team's brain. The package goes through the same preview and import as any team:
   nothing is created before the person checks it, and importing again updates what came in.
2. **Two doors.** The link to a GitHub repository (the server reads only the paths under `.claude/`,
   the root `CLAUDE.md` and the `.mcp.json`, up to 300 files, through the same reader as skills by
   link) or the project folder chosen on the computer (the browser reads only those files; the rest
   of the project does not leave the machine).
3. **What has no equivalent is stated.** Each subagent's tool list and model, the `.mcp.json` MCP
   servers and the `settings.json` permissions and hooks appear under "not included", with where to
   adjust them here (Access, Brain, Apps, Autonomy).

## Consequences

- A repository with subagents becomes a team in Broto in two clicks, with the preview in between.
- The agents arrive with the provider chosen at import; each one's tools and model are adjusted
  later, agent by agent.
- The path filter (`caminhoDoClaudeCode`) checks segment by segment, with no regular expression over
  the outside text, and refuses a path longer than 300 characters: a long or malicious path does not
  hang the read.
