# 0069. A suggested routine when connecting an app

- Status: accepted
- Date: 2026-12-15

## Context

Someone who connects an app (Stripe, GitHub, a CRM) stops there. A routine shows the agent working
on what was connected without anyone asking. But creating one requires knowing that Routines
exists and choosing agent, time and text, and almost nobody gets there.

## Decision

1. **One fixed routine per app**, in a table on the web side (`rotinaDoApp`). An app with no
   routine in the table (Notion, Slack, own server) shows nothing.

   | Apps | Routine | When |
   |---|---|---|
   | GitHub | PRs waiting for review | weekdays, 9am |
   | Sentry | New errors | weekdays, 9am and 3pm |
   | Intercom | Customers waiting for a reply | weekdays, 9am and 2pm |
   | Linear, Asana, ClickUp, Monday, Atlassian | Overdue tasks | weekdays, 9am |
   | Stripe, PayPal, Square | Failed payments | every day, 9am |
   | HubSpot, Pipedrive, Attio, Close | New leads | weekdays, 9am |
   | Vercel, Netlify | Failed deploys | weekdays, 9am |

   Every routine's text ends with "If there is nothing, post nothing".
2. **Where it shows up, with no new step:**
   - below "Connected account", on return from OAuth (`?conectado=<id>`);
   - on the connection page.

   The card shows the name, when it runs, the text, "Who does it" and the buttons "Create routine"
   and "Not now".
3. **Who does it:** only agents with access to the app (`app:<id>` other than `nenhum`), with the
   main one last. With none, the card says to give an agent access instead of creating.
4. **In the conversation of whoever created it with the agent,** because what the app shows may
   belong to that person alone. Once created, the routine runs the first time right away, and the
   card says when it runs again.
5. **It disappears:**
   - when the routine is created;
   - with "Not now", remembered in this browser;
   - when a routine with the same name already exists.

## Consequences

- Everything runs on a schedule, never on an app event: an event per email or payment would wake
  the agent for each one.
- The table is fixed and in Portuguese. A new app in the catalog only gets a routine once it is
  added to it.
