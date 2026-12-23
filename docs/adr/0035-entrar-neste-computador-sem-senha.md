# 0035. Sign in on this computer, without a password

- Status: proposed
- Date: 2026-12-11

## Context

The desktop app runs the person's own server. Asking for e-mail and password every time, on the same machine,
is friction with no security gain (#356).

## Decision

- Off by default (`ENTRAR_NESTE_COMPUTADOR=ligado` turns it on). It only applies with a loopback server, `APP_TOKEN`
  set and no trusted proxy (`TRUST_PROXY`). A non-local origin, a request without a connection IP, a proxy header
  (including from a funnel) or an outside Host gets 404.
- The desktop app asks for a single-use ticket (60 s) with the `APP_TOKEN`, stored only as a hash. The resulting
  session lasts 8 h.
- **An account with 2FA also gets in through this path.** Whoever has the `APP_TOKEN` already controls the computer, so the
  second factor protects nothing more here. The `conta.entrada_local` trail carries `totpPulado: true` in this case.
- **Mode for a single-person server.** It always signs in as the first person created. Do not turn it on on a server
  shared by several people.

## Consequences

- Every sign-in leaves a trail; the session can be ended at `/api/conta/sair` and is not valid after that.
- If the server starts to have several people on the same machine, this ADR needs to be revisited.
