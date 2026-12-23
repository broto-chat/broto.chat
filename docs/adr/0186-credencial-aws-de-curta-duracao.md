# 0186. Short-lived AWS credential in the vault

- Status: accepted
- Date: 2026-12-17
- Related: 0062 (GitHub in commands), 0096 (vault on screen), 0184 (database through SSH tunnel)

## Context

To investigate production (CloudWatch logs, queues, functions), an agent needs an AWS credential in
its commands. A vault key becomes an environment variable as it is. A long-lived AWS key there sits
in the environment of every command, and if it leaks through a log or a script it stays valid until
someone rotates it.

## Decision

1. **The item says it is AWS by its content:** `aws_access_key_id=...`, `aws_secret_access_key=...`,
   `region=...` (default `us-east-1`) and, optionally, `role_arn=...`, separated by line break,
   space or semicolon. The vault password field strips the breaks, and the reader accepts that.
2. **The command receives only the session.** When a command asks for this item, the server calls
   the region's STS (`GetSessionToken`, or `AssumeRole` with `role_arn`, session `broto-<agente>`)
   for 15 minutes, with the SigV4 signature made here (`node:crypto`, checked against the official
   `get-vanilla` vector). The command receives `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`,
   `AWS_SESSION_TOKEN`, `AWS_REGION` and `AWS_DEFAULT_REGION`. The long key never enters the environment.
3. **The session is reused** in memory until 5 minutes before it expires. The session values are
   hidden from the output like any command secret.
4. **The error gives the AWS code** (`InvalidClientTokenId`, `AccessDenied`), never the key.

## Consequences

- A credential that leaks from a command expires within 15 minutes.
- The real permission remains that of the AWS user or role: the team should grant read-only.
- Each new session costs one STS call. Without access to STS, the command with this item fails with the reason.
