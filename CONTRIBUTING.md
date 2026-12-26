# Contributing

Thanks for wanting to help. This guide is short on purpose.

By taking part, you follow the [Code of Conduct](CODE_OF_CONDUCT.md). Security flaws do not go
in a public issue: see [SECURITY.md](SECURITY.md).

## Before you start

1. Open an issue before a large pull request. Use the bug or improvement template and describe
   how to know it is done.
2. Wait for someone on the project to accept the issue. That way nobody does work that does not land.
3. Read [AGENTS.md](AGENTS.md): style, code rules and an ADR (`docs/adr/`) for each
   architecture decision.

## Run and test

You need [Bun](https://bun.sh). Full walkthrough in
[docs/como-testar.md](docs/como-testar.md).

```bash
bun install
bun run dev          # server on :3000 and front end on :5173
bun test             # no network and no external database
bun run typecheck
bun run lint
```

The last three must pass before you open the pull request.

## Pull request

- Your own branch, named like `type/scope` (for example `fix/login-sso`).
- Small and focused on one issue. Write `Closes #number` in the description.
- Short commits in the format `type(scope): what changed` (feat, fix, chore, docs, test, refactor,
  ci).
- You do not need a co-author line. If a commit has one, it can only be Claude, never an agent name
  (see [AGENTS.md](AGENTS.md)).
- A new rule comes with a new test, in the same folder (`*.test.ts`).
- Never include credentials, keys or environment files. CI blocks that.
- A change that touches login, the vault, sessions or permissions gets a security review.
- The maintainers review and merge. Do not merge your own pull request.
- By opening your first pull request, you agree to the [contribution agreement](CLA.md).

## Release a version

The maintainers release: version PR, merge and only then the `v*` tag. The walkthrough, what
the pipeline publishes and what to do when something fails are in [docs/lancar-versao.md](docs/lancar-versao.md).

## Text and design

English, short, direct, no em dash. This includes issues, pull requests and comments. Colors and fonts only from `packages/tokens`. See
[docs/marca-e-escrita.md](docs/marca-e-escrita.md).

## License

The code is AGPL-3.0 ([LICENSE](LICENSE)). Your contribution comes in under the same license.
