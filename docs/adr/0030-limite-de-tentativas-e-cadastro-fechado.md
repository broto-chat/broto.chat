# 0030. Attempt limit and closed sign-up

- Status: proposed
- Date: 2026-12-10

## Context

With reach over the internet (Tailscale funnel, ADR 0025), the server stops being only the
person's machine. Today `/api/conta/entrar` and `/api/conta/cadastro` accept any number of
attempts, and anyone who reaches the address creates an account and workspace. This opens brute
force on the password and the TOTP code, email enumeration and sign-up of strangers on someone's server.

(Number 0026 is reserved for the visual identity and 0027 already belongs to the MCP bridge; this is 0030.)

## Decision

**Attempt limit** (per email and per origin address, in process memory).
- Sign in: 5 failures in a row within 15 minutes block that email for 15 minutes. Getting it right
  resets it. The block also applies to a wrong TOTP code.
- Per origin: 30 failures in 15 minutes block the address. Behind a proxy, the origin header is
  only trusted when `TRUST_PROXY` is on (env in `packages/config`).
- The block response is 429 with `Retry-After`, the same for an email that exists and one that
  does not, and the "email or password do not match" message stays the same in both cases.
- Blocks and failures become a trail event (`conta.bloqueada`), without the password or the code.
- Sign-up and the `brt_` connector follow the same rule per origin.

**Closed sign-up.**
- The server's first account creates the workspace. After it, sign-up without an invite is
  **closed by default**; only those with a valid invite (`convite`), SSO or SCIM get in.
- An owner option, in Settings › Workspace, opens sign-up again (`cadastroAberto`). Changing the
  option goes in the trail.
- A local-only server (no PUBLIC_URL) keeps today's behavior, so as not to break first use.

## Consequences

- Reduces brute force and sign-up of strangers when broto is exposed on the internet.
- The in-memory counter disappears on restart; acceptable for a local process. A database of
  attempts only if the server becomes multi-instance (new ADR).
- Whoever gets the password wrong 5 times waits 15 minutes; the screen shows how long is left.
- Implementation and tests (block, reset on success, same 429 for a nonexistent email, sign-up
  without invite refused, with invite accepted) go in an issue for @dev1 (server) and @dev2 (screens).

## Implementation notes

- The limiter (`limite.ts`) uses a sliding window and counts only failures: whoever gets it right
  does not spend the limit. When it overflows, the key stays blocked until the oldest failure
  leaves the window.
- On routes limited by origin, 401, 403 and 404 count as failures; on routes that create things,
  like sign-up, every request counts.
- With `TRUST_PROXY`, the origin is the last item of `X-Forwarded-For` (what the trusted proxy
  added), then `X-Real-IP`. Without `TRUST_PROXY` both headers are ignored and the connection IP
  applies: otherwise anyone could forge the header to escape the limit.
- A wrong TOTP code has a growing block per account: from 5 failures in a row, 30 s, then double
  on each new failure, up to 1 hour. Getting it right resets it.
- TOTP follows RFC 6238 (6 digits, 30 s steps, HMAC-SHA1). It accepts the previous, current and
  next step, for clocks slightly off, and never a step equal to or before the last one accepted:
  the same code does not go in twice (section 5.2).
