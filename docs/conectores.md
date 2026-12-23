# Connectors (apps)

How an app gets into broto, what each one needs to have and what to avoid. The decision is in ADR 0172;
this guide is the checklist.

## What each thing is

- **Catalog app:** an official MCP server that we checked, in `CATALOGO_APPS`
  (`packages/tipos/src/catalogoApps.ts`). It has an address, a way to sign in, documentation and a guide.
- **Connection:** an app connected in a workspace, with someone's account. An app can have several connections
  (0128). Each connection has its own tool prefix.
- **Guide (the app's plugin):** the text the model reads about the app. `indice` goes in the prompt, one line
  per connection; `uso` arrives together with the tools found.
- **Skill:** a work instruction in the SKILL.md format, tied to an agent. It is not the app's.

## To put an app in the catalog

1. **Official server**, from the vendor itself, over https. A third-party server only with a reason in the
   issue.
2. **Address with the smallest useful set of tools.** If the server has groups (`toolsets`,
   `X-MCP-Toolsets`), start with its default. Never `toolsets=all`.
3. **Count the tools and the size** of the definitions on the first connection. Above 80 tools
   or 100 KB, say in the issue which groups stay and why.
4. **Way to sign in:** OAuth with automatic registration when available. Without automatic registration,
   `precisaCliente` says where to create the app. Token: `ajudaToken` with the exact permissions and
   `linkToken` for the creation page.
5. **`docs`** points to the MCP server page, not to the product's home page.
6. **`guia`**, written from the official documentation:
   - `indice`: what the app covers, in one line, up to 100 characters.
   - `uso`: up to 500 characters. How to find things (search, identifiers), what to read before
     writing and what has a real effect (money, messages to people, production).
   - Do not cite a tool name you did not see on the server.
7. **Run** `bun test packages/tipos/src/catalogoApps.test.ts` and really connect once, through the Apps
   screen, before the PR.

## What to avoid

- **Turning everything on.** `toolsets=all`, "all tools" or a server with hundreds of them blows the
  model's context. It is what brought Claude Code down on a production server.
- **Trusting the server's text.** The `instructions` and tool descriptions come from outside:
  for a catalog app, the guide is ours; for a custom app, the text goes marked and cut.
- **Dispatcher approval.** When a tool goes through search or a dispatcher, the risk
  and approval of the real tool apply.
- **Broad access by default.** A new app does not come in as "write" for all agents.
- **Hiding the reason for an error.** An app or CLI error stores the error text first and the raw one only
  after: the report cuts at 500 characters.
- **Changing the tool list in the middle of a run** without a way to tell the client. The bridge is
  HTTP without a session; its list is fixed during the run.
- **Promising a tool the agent does not have.** If it is missing, the agent says what is missing and who can connect it.

## How a connection behaves

- **Opening:** a remote connection is reopened every 10 minutes; a local command one (stdio), every
  hour. Opening waits up to 20 s; a tool call, up to 120 s. A local command is off
  by default (#691): it only runs if the server turns it on, and an old connection does not run on an exposed server.
- **Tools:** up to 500 per connection, description cut at 1000 characters. The name that goes to the
  provider is `slug__name`, with only letters, digits, `_` and `-`, up to 64 characters.
- **Result:** the text parts and the content of resources come together (the GitHub connector
  sends the file in a `resource` part; without it, the agent thought the read came back empty). The
  text is cut at 20 thousand characters.
- **Headers:** the person's extras go first and the connection's authentication applies over them.
  The GitHub app token only goes out over https to `api.githubcopilot.com` and does not share the request with
  another `Authorization`.
- **OAuth:** client ID and secret registered by hand (a server without automatic registration, like Asana)
  are stored separately and are not repeated in the OAuth data.
- **Read-only:** the person's marking holds while the fingerprint (SHA-256 of the whole definition the
  server sent) is the same. If the definition changes, the marking drops and the screen warns to review.
- **Usage logging:** if the database fails when recording usage, the call counts all the same.
- **GitHub token in git:** the agent receives the one from the official GitHub connection it writes with; Basic
  (email and token) does not work for git, and `Bearer x` or `token x` become just the token. The team token without an
  agent serves only for the server to read the events of GitHub routines and never goes to an agent; what
  the server reads from GitHub with it only reaches the agent that has at least read on an official
  GitHub connection.

## When an agent cannot finish

1. Open Settings › Workspace › Data and deletion › Error report. If the message ends cut off in a JSON of
   token usage, the reason came after the cut.
2. `duration_api_ms: 0` means the CLI stopped before calling the API: login, access or a request
   that is too large.
3. "Prompt is too long" with a small conversation: some connection brings too many tools. See the total on the
   Apps screen, take groups out of the address (in Datadog, delete `toolsets=all`) or remove the access of
   agents that do not use the app.
4. On the server, run the CLI with the same login folder as the account to see the whole error:
   `CLAUDE_CONFIG_DIR=<account folder> claude -p hi --output-format json`.
