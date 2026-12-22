# 0182. Skill attachments

- Status: accepted
- Date: 2026-12-17
- Related: 0031 (skills), 0101 (skills by GitHub link), 0108 (bring agents from Claude Code)

## Context

A Claude Code skill is usually a folder: the SKILL.md plus the scripts and references its steps
cite (`scripts/checa.sh`, `referencia.md`). Broto stored only the text of SKILL.md, and an agent
that followed "run scripts/checa.sh" could not find the file.

## Decision

1. **Text attachments come along.** On import by GitHub link, on the Claude Code import (link or
   folder) and in the `broto.time` package (`habilidades[].anexos`), the files in the skill folder
   become attachments of the skill. Text only, with a known extension (scripts, Markdown, JSON,
   YAML, SQL and the like), on a relative path with no `..` and no hidden file; up to 30 files,
   100 KB each and 400 KB in total. Binaries, images and `.env` are left out. The folder of a skill
   inside another skill does not go into the outer one.
2. **Its own table** (`habilidade_anexos`, deleted along with the skill), in
   `@broto/db/anexosDaHabilidade`.
3. **At use time.** `usar_habilidade` writes the attachments to `.habilidades/<nome>/` in the
   agent's folder (on the server or on its machine) and says where they are. If it cannot write,
   the text of the attachments comes in the reply, up to 20 thousand characters.
4. **Exporting the team exports the attachments**, and importing again replaces the attachments
   with those from the source.

## Consequences

- A skill with scripts works here as it does in Claude Code, as long as the scripts are text.
- Attachments run with the same command access the agent already has. Nothing runs by itself on import.
- The GitHub link reads at most 150 attachments at a time, to avoid spending the request quota.
