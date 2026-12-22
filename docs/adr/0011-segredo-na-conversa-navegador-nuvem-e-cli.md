# 0011. Secrets asked in the conversation, browser from the inside, cloud VPS and the broto command

- Status: accepted
- Date: 2026-12-10

## Context

ADR 0010 left four loose ends: the agent had no way to ask for a missing login or key without the
password passing through the conversation; it only saw the browser through a screenshot; the
"cloud" machine was just a card; and installing required knowing the monorepo.

## Decision

**Asking for a secret is an approval that is answered by typing.** The `cofre_pedir` tool has
`pedePessoa`: it always stops, even with "always allow" or with the approval rule turned off. When
the tool is `cofre_pedir`, the approval card replaces "Allow" with fields (user and password, or
the key value) and "Save to the vault". The value goes in the same request that decides the
approval, is encrypted and stored with access only for whoever asked; the conversation, the
history and the model never receive it. Reusing the approval gives the run's wait, the inbox and
the decline for free. The `cofre` group now comes with "read" (see the names and ask); using it
stays under "write".

**The browser is also read from the inside.** The agent's Chrome opens with
`--remote-debugging-pipe` (no network port: only the machine process talks to Chrome, so other
users of the computer cannot reach the agent's browser; before it was `--remote-debugging-port=0`
on 127.0.0.1). The machine's `pagina` order uses the DevTools Protocol to read the current tab
(address, title, text, links, fields) and to click and fill by visible text, label, placeholder or
selector. The tools `navegador_ler`, `navegador_clicar` and `navegador_preencher` return text, and
the last two also the screenshot. Mouse and keyboard remain for what the page does not expose.
Passwords still go only through `cofre_digitar`.

**A cloud machine is a VPS in the person's account.** `apps/server/src/nuvem.ts` defines a
`ProvedorNuvem` (create, IP, delete) with DigitalOcean and Hetzner. The API key lives in the vault
(`DIGITALOCEAN_TOKEN`, `HCLOUD_TOKEN`) with no agent having access. The VPS cloud-init only runs
the machine installer with `--tela --servico`; removing the machine deletes the VPS. It requires a
public `PUBLIC_URL`. broto.chat's own cloud comes later as one more provider of the same
interface.

**Installing is one command.** The server serves `GET /api/maquina/instalar.sh` (with its own
address already inside) and `GET /api/maquina/programa.js` (the machine in a single file, built
with `Bun.build` the first time). So `curl … | sh -s -- --token T` works without a published
package. The token got the `bm_` prefix, so it never starts with a hyphen. `apps/broto` is the
`broto` command (`iniciar`, `verificar`, `preparar`, `conectar`, `servico`), core of the desktop
app, and `scripts/instalar-vps.sh` brings up the whole broto.chat on a VPS as a service.

## Consequences

- The cloud providers were tested with simulated responses; the first real VPS is the missing
  test.
- Chrome's debugging port is local, but another user of the same computer could reach it; on a
  shared machine, prefer a container or VPS. (No longer true with `--remote-debugging-pipe`, #15:
  there is no port anymore. See the update below.)
- The desktop app with a window will call `broto` underneath; macOS and Windows do not have the
  agents screen yet.

## Notes

- Chrome talks to the machine through fds 3 (input) and 4 (output), with JSON messages separated
  by a null byte. The machine refuses to open the browser with `--remote-debugging-port` or
  `--remote-debugging-address`.
- Filling a field uses the native `value` setter, so React and similar notice the change. After
  clicking or filling, the page read retries once, because the page may be switching.
- Without a desktop (Mac or Windows running "This server", Linux without Xtigervnc), the agent's
  Chrome runs without a window, with its own profile, and the screenshot, mouse and keyboard act
  inside the page, without touching anyone's screen. The screenshot counts by the size of the PNG
  itself, because windowless Chrome subtracts its bar from the height and that is the size where
  the mouse clicks. Keys are checked before typing the text: an unknown key becomes an error
  without leaving anything half done.

## Update: the text up to date with the code (2026-12-21)

What changed since the decision, without changing what it decided:

- **There is no debugging port anymore.** Since #15, the agent's Chrome only talks through the
  pipe (`--remote-debugging-pipe`), and the machine refuses `--remote-debugging-port` and
  `--remote-debugging-address`. The consequence about another user reaching the port no longer
  applies.
- **Using the vault is also a read.** `cofre_digitar` moved to the "read" level of the `cofre`
  group with ADR 0096 (#587): the item is already released agent by agent. In the group, only
  `banco_consultar` stayed under "write".
- **The VPS cloud-init** runs the machine installer with `--tela --dev --servico`: `--dev` (Node,
  Python with venv and compilers) came in with the agent's computer as a working Linux (#563).
- **The `broto` command** gained `doctor` (data, server, `/api/health` and MCP bridge; #66) and
  `segredo trocar` (swaps `BROTO_SECRET` and re-encrypts the vault; #556), besides the ones the
  decision lists.
- **The desktop app** (ADR 0020) does not call `broto`: it starts the compiled server
  (`broto-servidor`) and the compiled machine (`broto-maquina`). The machine already had screen,
  mouse and keyboard on Mac and Windows since the computer mode, on the same day as this decision.
