# 0081. Come back when a page changes or a link is called

- Status: accepted
- Date: 2026-12-15

## Context

The agent already comes back at a set time (`agendar_retorno`) and, since ADR 0080, when one of its
processes ends. What is missing is coming back when something outside happens: the deploy went
live, an order's status changed, CI finished, the payment came in. Today it schedules returns every
10 minutes and checks by hand, spending runs, or asks the person to let it know.

## Decision

1. **`voltar_quando`** (`tarefas` group, write, low risk), on top of the watchers table from ADR
   0080, always back to the conversation and thread it was requested from:
   - `pagina`: checks the page from time to time (minimum 5 min, default 15) and comes back when a
     text **appears**, **disappears**, or when the visible text **changes**. The reading is the
     same as `abrir_pagina`: `buscaSegura`, the agent's site list, only the text a person would see.
     The first reading happens right away: a wrong address or a site outside the list fails now, and
     a condition that already holds does not create a watcher.
   - `link`: an address `/api/gancho/<segredo>` (24 random bytes; the database stores only the
     hash), which accepts GET or POST and hands up to 16 KB of the body to the agent as outside
     content. By default it wakes on the first call and goes away; with `repetir`, it wakes on every
     call until the deadline, once per delivery id (`idempotency-key`, `x-github-delivery`,
     `webhook-id`).
2. **Deadline** of 72 hours by default, up to 30 days; once expired, the watcher goes away without
   waking anyone. Up to 20 active page and link watchers per agent.
3. **`ver_vigias`** lists the active ones (including process ones) and **`cancelar_vigia`** turns
   one off.
4. A page that fails 6 times in a row wakes the agent once saying it does not open, and the watcher
   stops. An archived agent or one without web access has its page watchers cancelled.
5. The return link goes through the same per-IP limit as the other addresses with a secret.

## Consequences

- The agent waits for an event without spending a run: a page check is an HTTP read, not a model
  turn.
- Whoever sees the link can wake the agent; the incoming text is marked as outside content, and the
  link wins.
- A page that only shows its content with JavaScript does not change for the watcher; in that case
  the path remains the machine's browser with `agendar_retorno`.
