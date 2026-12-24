# 0225. Audit summaries are translated on read

Status: accepted

## Context

Audit records are written as English sentences in many places. A person whose account is in Portuguese saw the history in English, including records written before any translation existed.

## Decision

The stored summary stays in English. The server translates it when a screen reads it, matching the sentence against templates grouped by event type (`apps/server/src/auditLanguage.ts` and `apps/server/src/messages/pt-BR/audit.ts`). Export and webhook keep the English text.

## Consequences

Old records are translated too, with no migration. A sentence with no template stays in English, so a new record needs its template. Changing the English wording breaks the match until the template follows.
