# 0143. Where Broto runs: one page for the server, this computer, the machines and the phone, and the app that does not close when the local server fails

Date: 17/12/2026 · Status: accepted

## Context

Knowing where Broto runs meant opening four places: Server, This computer, Machines and the phone pairing, which lived inside Your account. On the screen for a new VPS there was no price, and the text talked about `PUBLIC_URL`. A cloud machine that never connected stayed "creating" forever. In the app, if the local server did not start, the window closed without any way out. The cloud option on first use appeared even with the cloud closed. Copy and restore on This computer did not say whether they worked.

## Decision

1. **One page, "Where Broto runs"**, in the "Where it runs" group of the settings. It has a block for each place, and each block says in one line what is happening and leads to the detail:
   - the server, with its health for the owner;
   - this computer, only in the app;
   - the agents' machines, how many are on and which have errors;
   - the phone, with the QR.
   For whoever is not the owner, it also shows how to take Broto to a server. The phone pairing leaves Your account, which now has only a shortcut to it.
2. **Price in the VPS size choice**, read from DigitalOcean or Hetzner with the workspace key. It is cached for one hour. Without a key, or if the lookup fails, the screen shows the sizes without a price. The price is per month, in dollars. On Hetzner it changes by region: the lowest is shown, as "from".
3. **A cloud machine that does not connect becomes an error, with the reason:** 5 minutes without an IP, or 10 minutes with an IP but not connected.
4. **When the local server fails, the app asks instead of closing.** The options are try again, restore the last backup, open the log or quit. Restoring warns when there are agents working.
5. **On first use, the cloud shows "coming soon"** while it is not open.
6. **Copy and restore show the result.** On the web, This computer becomes an invitation to download the app.

## Consequences

- "Pair phone" in the search leads to Where Broto runs.
- The price shown is the provider's list price, in dollars per month, without tax or traffic.
