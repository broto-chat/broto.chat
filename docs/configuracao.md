# Server configuration

All the server's environment variables live in a single schema, in `packages/config/src/index.ts`.
No other package reads `process.env` directly: all read `config()`.
None is required: without an AI key, agents run in demo mode. On a VPS
installed by `instalar.sh`, the variables live in `/etc/broto-chat.env`, which only root reads (see
[vps.md](vps.md)); after changing, `sudo systemctl restart broto-chat`.
With Docker, they live in `docker-compose.yml`. In development, they live in a `.env` (template in
[.env.example](../.env.example)).

An invalid value brings the server down on startup, with the message of which variable is wrong: one line
per variable, without repeating the value (which may be a password).

## Address and network

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `3000` | Server port. |
| `HOST` | `0.0.0.0` | Where to listen: `0.0.0.0` (the whole network) or `127.0.0.1` (only this computer, as in the app). |
| `PUBLIC_URL` | `http://localhost:3000` | Address the browser uses. Applies to links, cookies and the apps' OAuth return. |
| `ENDERECO_INTERNO` | `http://localhost:PORT` | How this server's machines reach it (server behind a proxy). |
| `TRUST_PROXY` | `false` | `true` only behind a trusted proxy (nginx, Tailscale Funnel). The IP then comes from `X-Forwarded-For`. Without it the header is ignored, so nobody forges the IP and escapes the attempt limit. |
| `CONEXOES_REDE_INTERNA` | empty | Internal network hosts that apps over HTTP may reach, comma-separated (e.g. `localhost:8765,10.0.0.7`). Without it, an internal address is refused. With `HOST` on loopback, `localhost` already counts. |
| `CONEXOES_STDIO` | automatic | Apps via local command (MCP stdio), which run in the server process. `ligado` or `desligado`. No value: on only when the server listens on loopback and `PUBLIC_URL` is also from this computer (desktop app); a tunnel (Funnel) or a proxy expose the server even with `HOST` on loopback, so on an exposed server they stay off. |

## Data and secrets

| Variable | Default | What it does |
|---|---|---|
| `DATA_DIR` | `.broto` | Folder of the SQLite database, the secret and each agent's computer. Only the owner reads it (permission 700): the server creates it that way and closes one that already existed open when starting. |
| `BROTO_SECRET` | generated | Master secret (minimum 32 characters); the encryption keys derive from it. Without it, one is generated in `DATA_DIR/segredo`. |
| `BROTO_SECRET_NOVO` | generated | Only for `broto-servidor segredo-trocar` (ADR 0079): the new secret (minimum 32 characters). Without it, one is generated. |
| `WEB_DIR` | empty | Folder of the built front end, served by the server in production. |
| `MAQUINA_BIN` | empty | The already compiled machine program; turns on the "On this server" machines. |
| `APP_TOKEN` | empty | Token of the desktop app that started the server; opens the system routes (database backup, agents working). Minimum 32 characters. Without it, those routes do not exist. |

## Accounts, sign-up and email

| Variable | Default | What it does |
|---|---|---|
| `CADASTRO_ABERTO` | automatic | Sign-up without an invitation after the first account. The first account can always be created. No value: open only when `PUBLIC_URL` is local (`localhost`, `127.x`, `.local`, private network 10/8, 172.16/12, 192.168/16); on a public address (Funnel, VPS), closed. |
| `ENTRAR_NESTE_COMPUTADOR` | `desligado` | "Sign in on this computer" without a password (#356). Only applies with `HOST` on loopback, `APP_TOKEN` and the request coming from the computer itself, without a proxy. |
| `SMTP_URL` | empty | Mail server for invitations and notices: `smtps://user:password@host:465` or `smtp://host:25` (plain text, only on a local network). With a user in the URL, it uses AUTH LOGIN. Without it, the invitation becomes just a link to copy. |
| `SMTP_DE` | `broto.chat <naoresponda@broto.chat>` | Sender of the emails. |
| `LIMITE_TENTATIVAS` | `10` | Failed sign-ins per IP (or per email) in the window before answering 429. |
| `LIMITE_JANELA_S` | `900` | Window of the attempt limit, in seconds. |

## AI

| Variable | Default | What it does |
|---|---|---|
| `ANTHROPIC_API_KEY` | empty | Key used when the workspace has not registered its own. |
| `OPENAI_API_KEY` | empty | Same, for OpenAI or a compatible one. |
| `OPENAI_BASE_URL` | empty | Address of an OpenAI-compatible provider. |
| `OLLAMA_URL` | `http://localhost:11434` | Local Ollama, the no-cloud provider. |
| `CLAUDE_BIN` | `claude` | Claude Code command, for agents that run on it. |
| `CODEX_BIN` | `codex` | Codex command, for agents that run on it. |
| `MAX_CONTAS_IA` | `50` | Ceiling of AI accounts in use per workspace. |
| `CONTAS_IA_REDE_PRIVADA` | `false` | Accepts local AI accounts on a private network (10/8, 172.16/12, 192.168/16). Link-local is never accepted. |
| `PROVEDOR_REPETICOES` | `2` | Retries of a provider call on a transient error (429, 5xx, network); `0` turns it off. |
| `PROVEDOR_RECUO_MS` | `1000` | Wait before the first retry, in ms; doubles on each one. |
| `PROVEDOR_RECUO_MAX_MS` | `30000` | Ceiling of the wait between retries, in ms. |
| `VOZ_URL`, `VOZ_API_KEY`, `VOZ_MODELO` | empty | Voice message transcription (ADR 0077), in OpenAI's `/audio/transcriptions` format. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | empty | Google OAuth app (web application) for Meetings to follow each person's calendar, read-only. Authorized return address: `PUBLIC_URL` + `/api/calendar/google/callback` (the old `/api/agenda/google/volta` still answers). Without them, the calendar does not show. |
| `MEMORIA_EMBEDDINGS` | `desligado` | Similarity search in the agents' memory, with Ollama embeddings (ADR 0033). |
| `MEMORIA_EMBEDDING_MODELO` | `nomic-embed-text` | Ollama embedding model for that search. |

## Agent work

| Variable | Default | What it does |
|---|---|---|
| `EXECUCOES_SIMULTANEAS` | by memory | Agent jobs at the same time on this server. From 1 to 200. No value: 2 per GB of memory, from 4 to 50. For 50 agents together, `50` and about 25 GB of memory. |
| `COMANDO_TIMEOUT_S` | `60` | Maximum time of an agent command, in seconds (up to 600). |
| `COMANDO_MAX_SAIDA_KB` | `256` | Maximum output of a command, in KB; past that, the command is ended. |
| `FERRAMENTAS_LIMITE` | `60` | Above how many app tools they leave the initial list and the agent finds them by search (ADR 0041); `0` sends all. |
| `AGENDADOR_MS` | `30000` | Interval of the routine scheduler, in ms. |

## Updates, logs and audit

| Variable | Default | What it does |
|---|---|---|
| `BROTO_INSTALACAO` | empty | How the server was installed (ADR 0058): `vps` (through `instalar.sh`; updates by button and overnight) or `docker` (shows the command). No value, it does not look for a new version: that is the case of the desktop app, which updates itself, of development and of tests. |
| `BROTO_BUILD_COMMIT`, `BROTO_BUILD_DATA` | empty | Commit and date of the build, for the Docker image; the compiled binary already embeds them and they take precedence over these. `/api/health` shows the short commit (7 characters) and the date in `build`; a commit that is not hexadecimal or an invalid date gives `null`. |
| `CANAL` | `estavel` | Update channel (`estavel` or `beta`), shown on the Server screen. |
| `LOG_NIVEL` | `info` | Minimum log level: `debug`, `info`, `warn` or `error`. |
| `LOG_FORMATO` | `texto` | `json` (one line per event) or `texto`. See [observabilidade.md](observabilidade.md). |
| `METRICAS_TOKEN` | empty | Token (minimum 32 characters) that opens `GET /api/metrics`. Without it, metrics stay closed. |
| `AUDITORIA_WEBHOOK_URL` | empty | Webhook that receives the exported audit (JSON Lines). Without it, only the download exists. Sending does not follow redirects and waits at most 10 s; a field with a secret-like name (password, token, key, cookie and the like), at any level, comes out as `[oculto]`. |
| `NODE_ENV` | `development` | `development`, `test` or `production`. |
