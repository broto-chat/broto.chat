# 0219. Runs started by outside text ask before opening an address

Date: 2026-12-24 · Status: accepted

## Context

0218 holds writing actions in a run started by outside text. Opening a page and showing a web image are reads, so they still ran. The address is chosen by the model, and a planted text could ask it to put data in the address of a server it controls.

## Decision

- In such a run, every internet tool asks for a person, reading or writing. Web search is the exception: the query goes to the search service the team configured, not to an address chosen by the text.
- Command line providers lose their own web fetch and web search tools in such a run, so pages are only opened through broto.
- A routine source marked as own system keeps following the agent's autonomy.

## Consequences

- Trigger and GitHub routines that read pages start asking until a person marks the source.
- Still open: connected app tools that only read, and the web search built into other command line providers.
