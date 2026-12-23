# 0098. Vault login tied to the site and a value that does not go back to the agent

- Status: accepted
- Date: 2026-12-15
- Related: 0059 (help on screen), 0096 (vault on screen and a bridge that waits)

## Context

`cofre_digitar` puts the username or password of a vault login into a field without the agent seeing
the value. The review of ADR 0096 found three holes:

- Any open page received the value. An agent fooled by outside content could ask for the bank
  password on a page that was not the bank's.
- The "show password" button turns the field into text. The text that goes back to the agent carried
  the value (the field's label) and so did the screenshot. The mask only caught the exact value, and
  only in the response of `cofre_digitar` itself.
- The error of an action on the page and the error of the MCP bridge went back to the client
  unfiltered.

## Decision

1. **The login only works on its own site.** Before putting in any value, the server reads the address
   of the open page and refuses if it is not the item's site (the domain itself or a subdomain). With
   `campo_da_pagina`, the order carries the site and the page checks again, in the same script that
   fills in, so a page swap in the middle does not get through. A login without a site in the vault is
   refused, with the instruction to add the site. Keys have no site and stay as they were.
2. **The used value never comes back.** The server keeps, in memory only, the vault values that each
   agent used. Every page read, click, fill and error goes through a mask that swaps those values for
   `••••`. The label of a text field no longer uses the typed value.
3. **The screenshot is held back when the page shows the value.** With used values, before each
   screenshot the server reads the page; if it shows a vault value, it returns only a warning, with
   no image.
4. **Errors with a fixed message.** The streamed MCP bridge errors no longer repeat the exception text.

5. **Password and key only in a page field.** Without `campo_da_pagina` the text would land wherever
   the focus is, even in another application, outside the site tie and the mask. Only a login's
   username continues through the keyboard (and the screenshot after it is allowed). The machine only
   fills text or password `input`: `select`, `textarea` and `contenteditable` are refused, and a
   password only in `type=password`.
6. **Screenshot holding looks at the fields' value.** The page read brings the value of text fields,
   to catch "show password" (the field becomes text and the screenshot would show the password).

## Consequences

- The mask lives in server memory: it disappears when the server restarts, and keeps at most 500
  agents with secrets (the oldest goes out first). After that, a value used earlier is no longer
  masked.

- Known limit: the mask only covers values of 3 or more characters and the exact value. A page that
  shows it transformed (split, partial) gets through.
- Outside the browser (a screenshot of another application), the server cannot know what is on the
  screen. The screenshot is only held back when the open page shows the value.
- Logging in to a site through the agent now requires a page open on it, with the item pointing to it.
