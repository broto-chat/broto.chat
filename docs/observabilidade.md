# Server observability

For those who run broto.chat on a server. All local: nothing leaves the machine.

## Logs

Variables (only in `packages/config`):

- `LOG_FORMATO`: `texto` (default) or `json`. On a server, use `json`: one line per event.
- `LOG_NIVEL`: `debug`, `info` (default), `warn` or `error`.

Each request produces a line when it ends, with `ts`, `nivel`, `msg: "pedido"`, `id`, `metodo`, `caminho`, `status` and `ms`. A 5xx response is `error`, 4xx is `warn`, the rest is `info`. `/api/health` and `/api/metrics` are not logged.

```json
{"ts":"2026-12-11T16:00:00.000Z","nivel":"warn","msg":"pedido","id":"3f1c…","metodo":"GET","caminho":"/api/nada","status":404,"ms":2}
```

The `id` also comes back in the `X-Request-Id` header. If the request already carries a valid `X-Request-Id` (8 to 64 letters, digits, `.`, `_` or `-`), it is kept; that way you can follow a request from the proxy to here.

No secrets in the log:

- Fields named senha, token, secret, authorization, cookie or api_key come out as `[oculto]`.
- Text that looks like a secret (`brt_…`, `Bearer …`, `key=value`, address with user and password, provider keys) is replaced by `[oculto]`.
- The path hides the token of `/api/trigger/`, `/api/invite/` and `/api/mcp/`. The query string is never recorded.

### Agent runs

Each agent run produces a line when it starts and another when it ends, with `execucao`, `agente` and `workspace`. The end line also carries `estado` and `ms`. A failure of a run, of a step (`etapa`: `verificador`, `juiz de acordar`, `resumo`, `evaluation`) or of the provider (`codigo`) comes out as `error` with the same fields.

```json
{"ts":"2026-12-21T21:00:00.000Z","nivel":"info","msg":"run finished","execucao":"0mx…","agente":"0mx…","workspace":"0mx…","estado":"ready","ms":8421}
```

### How to read

To follow a run, filter by its id:

```sh
docker compose logs broto | grep '"execucao":"<id>"'
journalctl -u broto -o cat | jq 'select(.execucao == "<id>")'
```

Only the problems: `jq 'select(.nivel == "error" or .nivel == "warn")'`. Those of one agent: `jq 'select(.agente == "<id>")'`.

## Metrics

`GET /api/metrics`, in Prometheus text. It stays closed until you set `METRICAS_TOKEN` (minimum 32 characters) and requires `Authorization: Bearer <token>`. Without a token or with the wrong token: 401.

```sh
curl -H "Authorization: Bearer $METRICAS_TOKEN" http://localhost:3000/api/metrics
```

Series:

- `broto_pedidos_total{metodo,rota,status}`: requests per route (the pattern, like `/api/w/:ws/...`, so the labels stay few; a request that matched no route counts as `outra`) and status class (`2xx`, `4xx`, `5xx`).
- `broto_pedidos_duracao_ms_total{metodo,rota,status}`: sum of the duration. Divide by the total for the average.
- `broto_ativo_segundos`: time since the server came up.

The counters live in memory and reset when the server restarts.

## Error report

The server keeps recent errors in memory, separated by workspace: up to 100 per workspace (the oldest goes first, and one workspace does not push out another's errors) and up to 500 workspaces (the one idle longest goes), with repeats summed (`vezes`). Each owner only sees the errors of their own workspace. Nothing leaves by itself: the report only exists when the owner downloads it.

- A 5xx error from a workspace route (`/api/w/<workspace>/…`) enters as `origem: "servidor"`, with the method and the route (the pattern, without a token). A 5xx error outside a workspace goes only to the log.
- The web app reports by itself the errors nobody handled on screen (exception and rejected promise), each identical error once per session and at most 20. You can also report by hand at `POST /api/w/<workspace>/errors` (needs a session and belonging to the workspace), with `tipo`, `mensagem`, `pilha` and `onde` (the screen). It enters as `origem: "web"`. Each account sends at most 30 per minute; past that, it gets 429.
- An unhandled rejected promise goes to the log and the server carries on. It belongs to no workspace, so it does not enter anyone's report.
- A synchronous exception outside everything goes to the log and brings the server down, as before, because the state may have been left broken. Whatever looks after the service (systemd, Docker) brings it back up.

Before storing, each text goes through the same cleaning as the log and also replaces emails with `[e-mail]`, the user name in paths (`/Users/…`, `/home/…`, `C:\Users\…`) with `[pessoa]` and whatever is between quotes with `[texto]` (only what looks like a code name stays, like `'nome'`), so it does not carry message content.

To download, the workspace owner uses the Error report button in Settings, or opens:

```sh
curl -b "<session cookie>" -o relatorio.json http://localhost:3000/api/w/<workspace>/errors/report
```

The file carries the version, system (`so`, `arquitetura`), the server health (`saude`, the same as the Server screen), the workspace's errors, from newest to oldest, and, only for the server owner (whoever owns its first workspace), the configuration (`configuracao`). In each error, `ts` is the last time it happened, `primeiraVez` the first and `onde` the route (the pattern) or the screen. The person decides whether to send it to anyone. The errors reset when the server restarts.

In the configuration, only the settings listed in `apps/server/src/reportConfig.ts` show their value. Any other, including a new one, shows only as `[definido]` (or `null` when missing). Addresses show only the protocol and the host, and folders go without the person's name.

## Machine errors

The machine program (`broto-maquina`) writes each unhandled exception and rejected promise to `~/.broto-maquina/erros.jsonl` (or the `--raiz` folder), one JSON line per error, already without secrets, keeping the 200 most recent. An exception ends the program and the service comes back up; a promise is only recorded. The file does not leave the machine.

```sh
tail -n 20 ~/.broto-maquina/erros.jsonl | jq .
```
