# 0128. Robust connectors: several accounts of the same app, reconnecting, headers and Datadog

Date: 16/12/2026 · Status: accepted

## Context

The apps screen connected each app in only one way, and changing anything afterwards was hard:

- To replace an expired token, the person deleted the connection and created another, and in doing so lost who was using it and the tool marking.
- A second account of the same app (the company's GitHub and a client's, for example) had no path on the screen.
- Servers that expect the key in another header, or that sit behind a gateway, had no way to receive that header.
- Datadog was not in the catalog.

## Decision

- **Extra headers per connection** (https addresses only). The values are stored encrypted in the vault (`conexao:<id>:cabecalhos`), and the connection keeps only the names, which the screen shows ("Also sends: X-API-Key"). Up to 20 headers, with no line breaks, and the protocol's own headers are refused (Host, Content-Type, Mcp-Session-Id and others). The connection's authentication wins over an extra Authorization, and the GitHub app token never shares the request with another Authorization. Changing the address erases the headers, as already happens with the token (#678).
- **Reconnect** (`POST /conexoes/:id/reconectar`): signs in again without deleting the connection. With OAuth, it forgets the previous sign-in and opens the sign-in page. With a token, it replaces the key; empty keeps the current one. It also changes the custom OAuth app and the headers. Who uses it and the tool marking stay the same. It goes in the change trail, without secrets.
- **Another account of the same app:** from the connection menu, the same connect window comes with the app, the address and the users of the source connection, and asks for its own name. Each account has its own tool prefix.
- **How to sign in** to a custom server: Automatic, API key or Custom OAuth app. In automatic, the connection enters open and, if the server refuses for lack of an account (401 or 403), switches to OAuth and opens the sign-in page. With no name, the connection takes the name the server itself reports.
- **Advanced settings** also on the catalog apps: name, region or address, headers and custom OAuth app, always with the return address in view.
- **Connection menu:** Reconnect, Rename, Add another account and Disconnect.
- **GitHub:** the key field gets a "Create token" button, which opens GitHub's fine-grained token page, and the help says which permissions to check.
- **Datadog in the catalog:** official MCP server, with sign-in through OAuth or an access token (Bearer) and a choice of region (US1, US3, US5, EU1, AP1, AP2 and UK1). The regional addresses count as the vendor's for the read marking (ADR 0061).

## Consequences

- An expired credential is solved with Reconnect, without redoing accesses.
- The screen shows the name of the stored headers, never the value. Changing a header asks for the value again.
- Automatic depends on the server answering 401 or 403 without an account. A server that answers another error stays in error, and the person chooses OAuth.
