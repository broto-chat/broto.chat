# 0049. Quick chat in the notch: two new bridge messages and typed text that never becomes a secret

- Status: accepted
- Date: 2026-12-12
- Task: #777 (design spec approved by Duda). Extends ADR 0039.

## Context

The notch's "Quick chat" tab has a field to talk to Seiva without opening the app. It is the first
time the Swift helper receives **free text typed by the person**. Until now it only showed what
Electron sent and returned clicks (allow, deny, open), all with id and version, never text.

Free text opens three risks that clicks did not have:

- the person may type or paste a password, a key or a token, and "secrets never go through the
  model";
- the text may stay stored somewhere (disk, log, field history, clipboard);
- the helper could become a second client of the server, with its own session, which ADR 0039
  forbids.

## Decision

### 1. Two new messages, in version 1 of the bridge

Helper and app ship in the same package, so there is no new bridge version: these are new types inside
`v: 1`. Each line follows the usual rules (one JSON line, `v` checked first, an extra field
drops the message, no control characters, limit in UTF-16 units equal on both
sides).

- **`falar` (helper → app):** `{"v":1,"tipo":"falar","n":1,"texto":"..."}`.
  - `n`: integer from 1 to 1,000,000, the helper's counter, to match the reply.
  - `texto`: 1 to 1000 units, one line, no control characters.
  - **No destination.** There is no conversation, agent or workspace field: the helper does not choose
    where the text goes. `conversa`, `agente`, `workspace` or any other field drop the
    message.
- **`fala` (app → helper):** `{"v":1,"tipo":"fala","n":1,"estado":"...","texto":"..."}`.
  - `estado`: `enviando` (the app received it and is sending), `respondeu` (Seiva replied), `recusada`
    (the text looked like a secret and was not sent) or `erro` (session, permission, network; the helper
    offers to open the app).
  - `texto` only exists in `respondeu` (1 to 600 units, one line: the app strips line breaks and
    cuts with "…"; the full reply stays in the app). In the other states, `texto` drops the message.
    In `recusada` and `erro` the server message does not go, only the state (as in `decisao`, ADR 0039).
  - Only one at a time: while there is an `n` without a reply, the field stays off.

Listed in `LIMITES_NOTCH`, in `packages/tipos/src/notch.ts`, and mirrored in `Protocolo.swift`.

### 2. Where the text goes (only the app knows)

- The app (Electron) has the session. It sends the text to the server in a **single "Quick chat"
  conversation with Seiva**, in the workspace open in the app. Who creates and finds that conversation is the
  **server**, through its own route, one per person and workspace. The app never looks for a conversation by
  title.
- The message carries `onde: 'notch'` in the trail, like approval (ADR 0039). Today `onde` only exists on the
  approval route; the message route needs to accept and store it (server work, own
  issue).
- The reply comes back through the event stream the app already reads. The server filters by person as everywhere
  (#593). The app only passes the short text and the state to the helper.
- An approval that Seiva asks for in that conversation follows the usual flow: it appears as a request in the notch,
  high risk opens the app, and everything holds as in the app. Quick chat **gives no extra power** to Seiva.

### 3. Security of the typed text

1. **Only in the helper's memory.** The field text lives in a variable and disappears on send, on closing
   the notch or on quitting the helper. It never goes to disk: no saved draft, no `UserDefaults`, no state
   restoration, no undo history between openings. The helper does not write to the
   clipboard.
2. **No trace of the content.** Neither the helper nor the app records the text in a log, in the error
   registry, in telemetry or in the reason for a refusal. The bridge error for an invalid `falar` is only
   `invalida` or `longa`, without echoing the line. The app drops the text from memory as soon as the server
   replies or fails.
3. **Fixed vault notice.** The field always shows, unclosable: "Do not type passwords or
   keys here. Secrets stay in the vault." It is not a first-time notice.
4. **Send turned off if the text looks like a secret.** A single rule (below), on **both sides**:
   - the helper turns off the send button while the text matches (on each key and on paste), so the
     person sees it before sending;
   - the app **checks again** on receiving `falar`, without trusting the helper. If it matches, it does not send,
     drops the text and replies `fala` with `recusada`. The app decides.
5. **Helper without network.** It stays without network and without session (ADR 0039). The WKWebView loads nothing from
   outside. The reply text is inserted as **text** (`textContent`), never as HTML.
6. **The server is still the rule.** The app talks to the server as the person, with their session:
   same permissions, same audit, `onde: 'notch'`. Without a session, `erro` and the app opens.
7. **No queue.** If there is no session in the app, the field shows the error state instead of
   storing the text for later: nothing stays in a queue.

### 4. The "looks like a secret" rule

Pure function `pareceSegredo(texto)` in `packages/tipos` (the app and the rest of the repository already have similar
lists in `cerebro.ts`, `logSeguro.ts` and `motor/barra.ts`: the implementation merges them all into one,
without creating a fourth) and its mirror in Swift. It matches, anywhere in the text:

- a key with a known prefix (`sk-`, `sk-ant-`, `gh[pousr]_`, `github_pat_`, `xox[abprs]-`,
  `AKIA…`, `AIza…`);
- an `Authorization:` header or `Bearer` followed by a token;
- a `-----BEGIN … PRIVATE KEY-----` block;
- a JWT (three base64 pieces separated by dots, the first starting with `eyJ`);
- a label and value pair with `senha`, `password`, `token`, `chave`, `secret` or `api key` followed by `:`
  or `=` and a value without spaces (the phrase "qual a senha do wifi?" does not match);
- "minha senha é …" and variations (`a senha é`, `my password is`);
- a card number: 13 to 19 digits, with spaces or dashes, that pass the Luhn check;
- a single word of 32 or more characters, without spaces, from `A-Za-z0-9_+/=-`, with at least 3 of the 4
  classes (uppercase, lowercase, digit, symbol) and that does not start with an id prefix of the
  product itself (`ag_`, `ok_`, `ex_`).

When in doubt, block: a false positive costs little (the person rewrites or uses the app), a false negative
costs a key in a model. The rule is a closed, tested list, not an attempt to be perfect.
The app is the final barrier; the helper's is only to warn early.

### 5. Tests (v1.json read by both sides)

The implementation adds to `apps/desktop/notch/protocolo/v1.json`, and both tests (TypeScript and
Swift) already read the file:

- `entrada.validas`: `fala` in each `estado`, with `texto` only in `respondeu`;
- `entrada.invalidas`: `respondeu` without `texto` or with empty `texto`; `enviando` or `recusada` with
  `texto`; unknown `estado`; `n` missing, zero or text; `texto` with a line break; `texto` of
  601 units; extra field (`conversa`);
- `saida.validas`: `falar` with `n` and `texto`;
- `saida.invalidas`: without `n`, without `texto`, empty `texto`, `texto` as a number, with a line break, of
  1001 units; with `conversa`, `agente` or `workspace`; and `fala` in the wrong direction (it is inbound);
- a `segredos` section with `parecem` and `naoParecem`, read by both tests: one example for each
  item in the step 4 list, **assembled in pieces in the test** (prefix plus repetition) so the file
  contains nothing that looks like a real key, and normal phrases that must not match ("Marca a
  reunião de amanhã às 9h", "Qual a senha do wifi do escritório?", "Abre https://exemplo.com/a/b").

In addition, app tests: text that looks like a secret does not reach the server (the fake fetch is not
called) and comes back `recusada`; a helper that sends `falar` with a destination drops the message; no session
returns `erro` without storing the text; one `n` at a time; none of the text appears in the log (the test captures the
log); a reply with HTML is shown as text.

### 6. Out of scope

Attachments, voice, several conversations, agent choice and conversation history in the notch. The notch has one
conversation only, with Seiva; the rest is the app.

## Consequences

- The helper now holds free text, but only in memory, without network and without its own destination. The worst
  a compromised helper can do is send text to Seiva, as the person, with the same secret rule checked in the app.
- Two more bridge messages and a secret rule duplicated in Swift, kept equal by a list of
  examples that both sides read.
- The server gains a route to find or create the "Quick chat" and starts accepting `onde` in the
  message: issue for the server owner.
- The secret rule becomes the only one in the repository if the implementation merges today's three lists.

## Discarded alternatives

- **The helper talking directly to the server:** goes against ADR 0039 (no session, no secret, no
  network).
- **Only the helper checking for secrets:** it runs outside the app process and is not trustworthy for
  that; the app checks again.
- **Text with line breaks:** would open the field to pasting long chunks (logs, multi-line keys). The app
  exists for that.
- **Sending the server error `texto` to the helper:** the message may contain data; only the state goes.
- **New bridge version (`v: 2`):** helper and app ship together in the same zip, so new types in
  `v: 1` are enough. If one day the helper can be older than the app, `pronto` starts listing
  features.
