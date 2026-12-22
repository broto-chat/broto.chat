# Google connectors (email, files and calendar) with local OAuth, research for issue #372

Date: 2026-12-16. Author: Marina (market). Sources read on 2026-12-16, with links at the end.

## Question

How does a broto.chat that runs on the person's computer or VPS connect Google's Gmail, Drive and Calendar without a fixed secret in the code, with the least possible access and without the token passing through the model? And how much does it cost and risk to go through Google's app verification?

## Summary and recommendation

1. Connect Google through Google's official MCP servers, with the MCP client we already have (ADR 0007). Since November 2026 they exist for Gmail, Drive, Calendar and others, and from 1 February 2027 Google requires AI agents to use these servers or the official CLI, not the direct REST API.
2. Default: each person uses their own Google Cloud project, in personal mode (only their account) or internal (their company). Neither asks for verification. broto guides the walkthrough, stores the client ID and the tokens encrypted and renews by itself.
3. An official verified broto.chat project is for later and is Enrick's decision. Sensitive scopes only ask for Google review; reading email and seeing the whole Drive are restricted and ask for a paid security assessment every year.

## Today (read in the repository)

- Apps come in through MCP (ADR 0007): HTTP or stdio, with open access, by token or by OAuth 2.1 with PKCE and automatic client registration. When the server has no automatic registration, the person pastes the client ID and secret.
- Tokens, PKCE verifier and credentials stay encrypted in the `segredos` table. The OAuth return is `GET /api/oauth/retorno`, found by `state`, at the `PUBLIC_URL` address.
- The app's tools become the agent's tools (`slug__tool`), with access per agent (`nenhum`, `ler`, `escrever`). What changes something in an app asks for ok by default.
- The model never sees the token: the server puts the header on the call to MCP and the agent only receives the tool's result.
- The catalog has no Google. There is no open issue about Gmail, Drive, Calendar or Google OAuth beyond this one.

## What changed at Google in 2026

- Official MCP servers, hosted by Google, one per product: `gmailmcp.googleapis.com`, `drivemcp.googleapis.com`, `calendarmcp.googleapis.com` and others, at the path `/mcp/v1`.
- Agents must use these servers or the official CLI. Enforcement starts on 1 February 2027. Building our own tools on top of Gmail's REST API would be swimming against the rule.
- The OAuth client used by an agent must be marked as a "client for an AI agent" in the Google console.
- Google's server asks the person for confirmation before sensitive actions (sending email outside, touching a shared event, reading another company's file) through MCP's form request (elicitation). Whoever cannot answer that request only reaches the `/mcp/v1self` path, with fewer tools and partial results.
- A new personal mode in the console: a project that only accepts the account of whoever created it, with no verification, no 100-person limit, no token that expires in 7 days and no "unverified app" screen.
- A terms addendum for AI tools forbids storing data taken from Workspace APIs for long and using agents to scrape those APIs.
- Free use with a published quota. Projects that exceed the quota pay the excess from 1 April 2027.

## How OAuth works in a local app

The flow is the authorization code with PKCE, the same one we already use.

1. The broto server generates the `state` and the PKCE pair (random verifier and the S256 challenge) and stores the verifier encrypted.
2. The person's browser opens Google's consent screen with the connection's minimum scopes.
3. Google returns to the return address with the code. The server exchanges the code plus the verifier for an access token (about 1 hour) and a refresh token.
4. The refresh token goes encrypted into the vault (`segredos`). The server renews the access token by itself before it expires and puts the header on each call to Google's MCP. The agent never receives the token, not even in an error.
5. Disconnecting revokes the token at Google and deletes it from the vault.

Return address, depending on the client type at Google:

| Client type | Accepted return | Serves for |
|---|---|---|
| Desktop app | loopback `http://127.0.0.1:<any port>` | broto on the person's computer and desktop app |
| Web application | registered address, `https` or `http://localhost` | VPS with `PUBLIC_URL` on `https` and local broto on `localhost` |
| TV and devices | no return, the person types a code on another device | does not work: the list of accepted scopes is short and leaves Gmail out |

Two cautions of the "desktop app" type. Google says that client's secret is not treated as a secret, so it can stay in open code, and PKCE protects the exchange. And the out-of-band flow (copy and paste the code) was turned off in 2022, so loopback is the only way back.

## Server and VPS

- With the person's own project, there is no problem: they create a "web application" client with the return `https://<PUBLIC_URL>/api/oauth/retorno`, as we already do with other apps.
- With a shared official client, the problem shows up: we cannot register each VPS's domain at Google. Two ways out. (a) The desktop app does the login by loopback on the person's computer and sends the encrypted token to the VPS. (b) A return hosted by us, like the ADR 0040 bridge, only relays the code to the VPS; with PKCE, the code alone is worth nothing without the verifier, which never leaves the VPS.
- A service account with delegation for the whole domain serves companies on Workspace, but needs the admin and goes through the same confirmation rules from Google. It stays for later.

## Minimum scopes per proposed tool

Google's classification: non-sensitive (basic review only), sensitive (Google review) and restricted (longer review and annual security assessment when data passes through a server).

| Agent tool | Minimum scope | Class | Note |
|---|---|---|---|
| Read and search email | `gmail.readonly` | restricted | `gmail.metadata` only brings headers and is also restricted: not worth it |
| Create a draft | `gmail.compose` | restricted | the official MCP uses this for drafts and sending |
| Send email | `gmail.send` | sensitive | alone, it only sends; reads nothing |
| Labels | `gmail.labels` | non-sensitive | |
| Search and read a chosen file | `drive.file` | non-sensitive | only files the person opened or chose in Google's picker |
| Search and read across the whole Drive | `drive.readonly` | restricted | only if the person asks; `drive` (everything) never by default |
| See events | `calendar.events.readonly` | sensitive | |
| Create and change an event | `calendar.events` | sensitive | |
| See availability | `calendar.events.freebusy` | sensitive | the official MCP lists this one; `calendar.freebusy` is the old equivalent |
| List calendars | `calendar.calendarlist.readonly` | sensitive | |

Rules for broto:

- Ask for scope per access, not everything at once. `ler` access asks only for read ones; `escrever` adds the write ones, with new consent.
- Start Drive with `drive.file`. The whole Drive is an explicit choice on screen, with a notice of what changes.
- Never ask for `https://mail.google.com/` (delete for good) or `drive`.

## Google verification: cost, deadline and risk

| Path | Verification | Cost | Friction for the person |
|---|---|---|---|
| Own project, personal mode | none | zero | create the project and the client (one page in the console), only their own account |
| Own project, internal (company on Workspace) | none | zero | the admin may need to allow restricted scopes for internal apps |
| Own project, external in testing | none | zero | up to 100 people, unverified app notice and login that expires every 7 days |
| Official broto.chat project, only non-sensitive and sensitive scopes | brand (2 to 3 business days) and sensitive scopes (about 10 business days) | no Google fee; needs a site, privacy policy and a video of the flow | none: one click to sign in |
| Official project with restricted scopes | everything above and restricted verification (about 6 weeks) with a security assessment (CASA) | accredited lab: US$ 675 to US$ 3,000 at tier 1 and US$ 3,000 to US$ 9,000 at tier 2, every year | none |

Risks of the official project:

- broto is open and runs on each person's servers. The client ID is public, and any copy can use it with our brand on the consent screen. An abuse suspends access for everyone.
- For Google, an app whose server touches restricted data needs the annual assessment. In an app that each person hosts, proving the security of installations we do not control is hard to defend.
- Before verification, the 100-person limit holds for the whole life of the project and does not reset.
- The AI addendum forbids storing Workspace data for long. Memory, wiki and team brain need a rule for what comes from Google.

Risks of the own project:

- Friction: the person needs a Google Cloud account and a few clicks in the console. In a company, the admin may block project creation.
- If the person chooses "external in testing", login expires every 7 days. The screen needs to explain and suggest personal or internal mode.

Other agent managers and local tools solve it in three ways. Hosted ones have a verified project and pay the annual assessment. Open local tools ask each person to bring their own client. And some use Google's official CLI, which does the login on the person's computer. Our case, local and open, fits bringing your own client.

## ADR proposal

Title: Google through official MCP, with the person's own project.

Decision:

1. Gmail, Drive and Calendar enter the catalog pointing at Google's official MCP servers (`/mcp/v1`), through the engine's MCP client.
2. The default entry is the person's own project in Google Cloud (personal or internal mode). They paste the client ID and secret; broto shows the walkthrough and the right return address.
3. OAuth with authorization code, PKCE S256 and `state`; refresh token encrypted in the vault; renewal and revocation by the server; the model never sees the token.
4. Scopes requested by access level, starting with the read ones and `drive.file`.
5. The MCP client answers Google's confirmation request with broto's ok card. Where there is no one to approve (a routine with no person), broto uses the `/mcp/v1self` path or refuses.
6. Data that comes from Google does not enter long memory or the wiki unless the person asks.

Alternatives:

- Own tools over the REST API: against Google's rule from February 2027.
- Verified official project from now: less friction, but annual cost, a deadline of weeks and risk of abuse of the public ID.
- Device flow for VPS: the list of accepted scopes does not cover Gmail.
- Google's official CLI on the agent's machine: works, but the login stays outside the vault and the token in the agent's folder, within reach of commands.

Consequences:

- The person connects Google the same day, without depending on our verification.
- There is configuration friction; the screen needs to be very good at it.
- Support for MCP's form request benefits any MCP server that uses confirmation.
- If Enrick approves the official project later, it comes in as one more option, without changing the architecture.

## Proposed issues by area

They are for Paula to decide. None was created on GitHub.

### 1. Gmail, Drive and Calendar in the catalog through Google's official MCP servers

Labels: área: servidor, área: web.

Context: the app catalog (ADR 0007) has no Google. Google publishes official MCP servers for Gmail, Drive and Calendar, which ask for an OAuth client from the person's own project.

What changes: three catalog items with the `/mcp/v1` address, entry by client ID and secret and an on-screen guide to create the project in personal or internal mode, with the return address ready to copy.

Acceptance criteria:

- The three apps show up in the catalog and connect with the pasted ID and secret.
- The guide shows the right return for local broto and for the VPS.
- The scopes requested follow the minimum scopes table, by access level.
- The screen warns when the project is in "external in testing" (login expires in 7 days).

### 2. Google OAuth: renewal, revocation and scope per access level

Labels: área: servidor, segurança.

Context: app OAuth stores encrypted tokens, but Google has its own rules: a 1-hour access token, renewal that can be revoked and scopes that grow with new consent.

What changes: automatic renewal before expiry, revocation at Google on disconnect, a request for extra scope when access goes up from `ler` to `escrever`, and a notice in the Inbox when renewal fails.

Acceptance criteria:

- PKCE S256 and `state` checked in a test, with no network.
- No token appears in a log, error or response to the agent (mask test).
- Disconnecting revokes and deletes from the vault.
- An expired login becomes a notice to the person, not a silent agent error.

### 3. MCP client answers the server's confirmation request

Labels: área: motor, área: web.

Context: Google's servers ask the person for confirmation before sensitive actions through MCP's form request. Without that support, the agent only reaches a limited path and gets an error on actions that ask for ok.

What changes: the engine declares form support, turns the server's request into an ok card in the conversation (with the choices the server offers) and repeats the call with the answer.

Acceptance criteria:

- Test with an in-memory MCP server that asks for confirmation: approving executes, rejecting ends.
- The card shows the app, the action and the server's choices, with no invented button.
- A routine with no person around refuses or waits, depending on the agent's autonomy.
- Our ok rule still applies first; the server's adds, never replaces.

### 4. Google data out of long memory

Labels: área: motor, segurança.

Context: Google's AI addendum forbids storing data taken from Workspace for long. Today memory, wiki and the team brain may store excerpts of any tool result.

What changes: results from apps marked as Google's do not become memory, a note or a skill without an explicit request from the person, and the connection screen says so.

Acceptance criteria:

- Test: a Gmail result does not enter automatic memory.
- An explicit request from the person stores it, and it stays in the trace.

### 5. Official broto.chat project in Google Cloud

Labels: área: ci e lançamento, pesquisa, bloqueada.

Context: with the person's own project there is friction. An official verified project removes the friction, but costs a deadline, a site, a privacy policy and, for restricted scopes, a paid annual assessment.

What changes: decide whether we will have an official project, with which scopes, and how the VPS receives the token (login through the desktop app or hosted return).

Acceptance criteria:

- Enrick's decision recorded in an ADR.
- If yes: project created, brand verified and sensitive scopes approved before asking for the restricted ones.

## Points that depend on Enrick

- Whether or not to have an official project in Google Cloud, in whose name, and with which domain, site and privacy policy.
- Paying the annual security assessment if we want restricted scopes (reading email, the whole Drive) in the official project.

## Sources

All read on 2026-12-16.

- Google, OAuth 2.0 for desktop apps: https://developers.google.com/identity/protocols/oauth2/native-app
- Google, loopback flow migration and end of the out-of-band flow: https://developers.google.com/identity/protocols/oauth2/resources/loopback-migration
- Google, OAuth for TV and limited-input devices: https://developers.google.com/identity/protocols/oauth2/limited-input-device
- Google, configure the Workspace MCP servers: https://developers.google.com/workspace/guides/configure-mcp-servers
- Google, person confirmation by form in MCP: https://developers.google.com/workspace/guides/mcp-elicitation
- Google Workspace Updates, MCP servers, CLI and quotas (2026-11-24): https://workspaceupdates.googleblog.com/2026/11/mcp-servers-cli-standardized-usage-tiers-now-available.html
- Google, Gmail scopes: https://developers.google.com/workspace/gmail/api/auth/scopes
- Google, Drive scopes: https://developers.google.com/workspace/drive/api/guides/api-specific-auth
- Google, Calendar scopes: https://developers.google.com/workspace/calendar/api/auth
- Google, restricted scope verification: https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification
- Google Cloud, app audience (personal mode, testing, 100 people, 7 days): https://support.google.com/cloud/answer/15549945?hl=en
- Google Cloud, when verification is not needed: https://support.google.com/cloud/answer/13464323?hl=en
- Google Cloud, security assessment: https://support.google.com/cloud/answer/13465431?hl=en
- CASA assessment lab prices (third-party compilation, 2026-12-13): https://www.stingrai.io/blog/google-casa-assessment-2026
