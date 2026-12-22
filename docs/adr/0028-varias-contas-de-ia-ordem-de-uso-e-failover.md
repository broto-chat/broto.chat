# 0028. Multiple AI accounts: order of use, failover and credentials

- Status: proposed
- Date: 2026-12-10

## Context

Today the server has one key per provider (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OLLAMA_URL`),
stored encrypted (ADR 0011) and read by `SEGREDOS` in `apps/server/src/app.ts`. Each agent points
to a provider and a model. The person wants as many accounts as they like (for example, several
Claude accounts), to choose which goes first and to let broto switch accounts when one hits the
limit. Reference for experience only; the design and the code are ours (issue #136).

## Decision

**An AI account is its own record.** Fields: id, workspace, provider, nickname (renamable), email
or label, plan (given by the person, never assumed), state (active, limit reached until a given
time, invalid, disabled) and position in the order. Adding, renaming, disabling and removing are
actions of the workspace admin and enter the trace (ADR 0021). Removing can be undone for a short
period, as in the rest of the product: the credential is only erased for good after it.

**The credential lives in the vault, the account keeps only the reference.** The value is
encrypted with AES-256-GCM (`cifra.ts`), like the other keys. The account row stores the secret's
id, never the value. The value only enters through the secret card of ADR 0011 (typed field,
never in a message). Claude Code accounts (computer login) keep an isolated configuration
directory per account, with permission 0700, instead of a key.

**The secret never passes through the model.** The engine resolves the credential at the moment of
the call to the provider, inside the server. It does not enter a prompt, tool result, trace, log,
SSE event, API response or error message. Provider errors go through a filter that replaces the
key with `***` before saving or showing. The API returns only the last 4 characters of the
account, and no route returns the full value, not even for the owner. Agents (including Seiva)
have no tool that reads or lists values; at most they see nickname and state.

**Order of use is a list per workspace, with a per-agent adjustment.** Each agent uses the
workspace order, unless it has its own (agents of different sectors may use different accounts).
The account on top goes first. An agent pinned to an account only uses that one.

**Failover on hitting the limit.** When the provider answers usage or rate limit (429, or the
equivalent Claude Code message), the account becomes "limit reached" until the time given by the
provider (or by a default wait with exponential backoff, capped at 5 h) and the call is redone on
the next eligible account in the order, at most once per account. Rules:

- accounts only switch on a limit error; an invalid credential (401, 403) marks the account as
  invalid, warns the person and also moves to the next; a model or content error does not switch accounts;
- failover only between accounts of the same provider and the same model family, or between
  providers the person marked as equivalent. Switching provider on its own would change cost and
  where the data goes, so by default it does not happen;
- each switch becomes a recorded effect (ADR 0021), with source account, target account and
  reason, and shows in the trace. It never happens silently;
- if all are at the limit, the run fails with a clear message and the agent's inbox tries again
  when the first account comes back (ADR 0017);
- the spending cap and autonomy (ADR 0014) apply summed across all accounts.

**Usage collection.** Per account, we keep tokens and estimated cost per call, the week's usage
and the 5 h window, and which agents used the account. Percentages come from the provider's limit
headers when they exist; when not, we show only what we measured, labeled as an estimate. We do
not store conversation content in the usage table.

**Permissions.** Viewing accounts and usage: admin and whoever the admin allows. Viewing does not
reveal a credential. Account management is workspace scope (ADR 0016); a sector does not see
another's accounts.

## Risks and what stays with the person

- **Each provider's terms.** Using several accounts, and alternating between them on hitting the
  limit, may be restricted by each provider's terms, mainly on individual plans. We do not decide
  that for anyone: Enrick reads each provider's terms before turning on failover between accounts
  of the same provider. Until then, failover ships off by default and the screen warns.
- Credential leak: mitigated by encryption, by the absence of a read route and by the error
  filter. Mandatory tests: key absent from logs, trace, SSE and errors; no route returns the
  value; accounts from another workspace or sector are invisible.
- Concurrency: two runs may mark the same account at the same time. The state change is an atomic
  update in SQLite.
- Losing `BROTO_SECRET` leaves the credentials unreadable. Already true for the vault; documented.

## Consequences

Replaces the "one key per provider" model with accounts. Migration: the existing environment key
becomes the "default" account on first start, with nothing for the person to do. The PRs of the
credentials tasks (#140 and #141) go through @dev6's security review; the screen only starts after
Duda's "approved design".

## Addendum (#1018): base address coming from the vault

The `OPENAI_BASE_URL` stored in the vault or in the workspace also goes through `buscaSegura`: the resolved IP is checked and pinned, and each redirect is checked again. Internal IP, loopback and link-local are refused. Only whoever administers the server allows an internal network: `CONTAS_IA_REDE_PRIVADA=true` (private ranges, never link-local) or the `OPENAI_BASE_URL` of the server environment, which skips the check because whoever writes it is the admin. A regular user account never allows it.

## Addendum: the address written in an account (SSRF)

Local account (Ollama, LM Studio): only http or https, no user and password. By default only this machine counts (loopback and `localhost`); private network only with `CONTAS_IA_REDE_PRIVADA`. Link-local (169.254/16, 0/8, fe80::/10, `::`, where cloud metadata lives) never counts. IPv4 mapped in IPv6 (`::ffff:a.b.c.d`, or the hexadecimal form the URL normalizes to) counts by the IPv4 inside. A host name other than `localhost` is refused: without resolving DNS there is no way to know where it goes.

OpenAI-compatible account: https only. A written internal IP never counts (loopback, link-local, `localhost` and `*.localhost`, and the reserved ranges that are not ordinary private network, like 100.64/10); private network only with the admin option, and then the written IP counts as an exception on the call. A host name passes at save time and is checked after resolving, on the call (`buscaSegura`). An account saved before this rule becomes invalid, with a fixed reason that the AI screen shows, and cannot be reactivated: delete it and enter as a local account, or the admin allows the private network. Tests in `apps/server/src/enderecoLocal.test.ts` and `contasIa.test.ts`.

## Addendum: account switching in the engine and local models

In the engine (`contas.ts`), each call asks the server for the account, which knows the order, states and keys; the engine receives the key on the spot and never stores it. Switching accounts happens on: exhausted limit, exhausted credit, disconnected account and expired login. Any other error goes to the caller, without marking the account. With no account of the provider, the old vault key applies. A pinned account that is unavailable does not fall back to another: pinning is asking for exactly that.

Local models (`runtimesLocais.ts`): broto probes only Ollama (`127.0.0.1:11434`) and LM Studio (`127.0.0.1:1234`), with a GET on the model list, short timeout, not following redirects and not sending the person's data; whoever does not answer is left out. A model's RAM is estimated from the size in the name (about 0.6 GB per billion parameters, plus 1 GB of slack), and the screen warns when it exceeds 70% of the machine's RAM. The "good with tools" label comes from asking for a no-effect tool (`dizer_ola`): if it called it with the right arguments, it is good with tools; otherwise, chat only; a network or model failure stays "not tested", never a false label. The real context comes from the `num_ctx` of Ollama's Modelfile (`/api/show`); without it, Ollama uses 4096, even if the model can take more. The conversation takes about 35% of the window (the rest is for system, tools and reply), at about 3.5 characters per token, with a floor of 1,500 characters and the default budget as the ceiling.
