# 0234. A vault key goes into a page only on its site

- Status: accepted
- Date: 2026-12-25
- Complements: 0098 (vault tied to the site and a value that does not come back)

## Context

ADR 0098 tied the vault login to its site and left keys as they were, because a key had no site. So
`cofre_digitar` put a key into any page that asked for it, including one reached by following outside
content.

## Decision

1. A key may have a site, with the same field and the same rule as a login: the domain itself or a
   subdomain, checked by the server before the value is read and again by the page as it fills in.
2. A key without a site never goes into a page. It still goes to the terminal (`rodar_comando` with
   secrets) and to the tools that use it on the server.
3. Only a person sets or changes the site of a saved item. A request from an agent with `cofre_pedir`
   can suggest the site of a new item, shown on the card; it does not change an existing one.

## Consequences

- Keys saved before have no site. Filling one into a page now needs a person to add the site in the
  vault; the refusal says so.
- The terminal is not covered by this rule: a command that receives the key can send it anywhere.
