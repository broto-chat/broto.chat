# 0034. Pricing model and plans

- Status: proposed (draft for Enrick to approve; the final price is hers)
- Date: 2026-12-11
- Origin: issue #303

## Context

The whole backlog is technical and nothing defines how the product bills. Hosted agent plans
start at US$ 7 to 20 per month, and running alone on a cloud server costs much more (a 16 GiB VPS
goes over US$ 80 per month). Running on the machine the person already has is cheap, and this
favors local-first Broto: the core stays free and we charge for convenience.

This ADR gathers @marketing's table, @cto's cost and @paula's consolidated plan in #303.
The values below are the proposal consolidated in #303, not final prices.

## Proposed decision

- **Free local core.** Agents, conversation, vault, approvals and memory running on the person's
  machine have no charge and no artificial limit. It fits with "never more than the person" and
  "local first".
- **Personal: US$ 9 per month** (or the equivalent in reais with Pix, at a fixed price in reais; @cto
  reviews the margin if the exchange rate moves by more than about 5%). Estimated margin of 73% to 87% before
  fees. It delivers only the **hosted Bridge**. Sync and backup **are not promised**: they stay
  "to be confirmed" until @cto estimates storage and bandwidth.
- **Team: per workspace, not per seat.** Opens at US$ 29 per workspace with up to 10 seats,
  with a small fee per seat above that (to be defined after @cto prices SSO and SCIM
  support). US$ 49 only after a pilot with a few companies. It includes SSO and SCIM,
  audit trail, per-agent policies and support. Per-seat billing (the US$ 15 per
  seat figure was only a cost check) is not part of the proposal.
- **AI usage is always on the customer's account.** Broto does not resell models or pass on token
  costs. The key stays in the person's vault (ADR 0028 and 0029). So the price does not vary with usage
  and Broto does not become an intermediary for AI cost.
- **Nothing security-related sits behind a plan.** Vault encryption, approvals and the trail apply on the
  free tier. The paid tier sells convenience and team governance, not basic protection.

### Approve from the phone: free or Bridge?

Checked in the code (2026-12-11), without running the flow on the device:

- In server mode, `HOST` defaults to `0.0.0.0` (`packages/config/src/index.ts:15`), so
  the phone on the same network opens the server's local address and decides the request through the same route
  (`POST /aprovacoes/:id`, with `onde: 'celular'`, `apps/server/src/app.ts:2423`). The cookie only
  requires HTTPS if `PUBLIC_URL` is https (`app.ts:673`), so the local network over http works. None
  of this needs a public endpoint.
- In the desktop app, the server listens only on 127.0.0.1 (ADR 0024). The phone cannot reach it
  without Tailscale or the Bridge.
- Away from home (another network), only with a public address, Tailscale or the Bridge.

Proposal: **approving from the phone on the same local network stays on the free tier, in server mode**, because
it needs no public endpoint. Approving from anywhere without the user building their own network is the hosted
Bridge. I did not check whether there is a phone notification alert outside the network; if there is,
it depends on a public endpoint and goes to the Bridge.

## Demand and assumptions

- **Demand:** there is evidence only for companies in Brazil, and it is a hypothesis. There is no
  evidence at all for individuals. The Personal plan is a bet, not a market answer.
- **Unmeasured assumptions:**
  - Willingness to pay US$ 9 per month for the hosted Bridge.
  - Willingness of a company to pay US$ 29 per workspace for SSO, SCIM and audit.
  - Real cost of hosting the Bridge per customer (open connections, traffic).
  - Support cost of SSO and SCIM per team.
  - Storage and bandwidth cost of sync and backup (which is why they are not promised).
  - How many free users become paying, and whether the free local tier cannibalizes Personal (whoever exposes the
    Bridge on their own does not pay).

Each assumption must become a measurement before the price is fixed.

## Open

- Value of the per-seat fee above 10 on Team and the date to move to US$ 49 (depends on the pilot).
- Sync and backup: whether they join Personal or become a separate plan, after @cto's estimate.
- Final price, values in reais and billing start date: Enrick's decision. No release until
  she decides.

## Consequences

- The roadmap prioritizes what has a revenue destination: hosted Bridge (#295, #296), SSO/SCIM and
  audit (sync only after @cto's estimate). A new paid feature must say which plan it belongs to.
- Hosting the Bridge requires the same care with secrets and isolation between accounts already
  decided in ADRs 0011, 0016 and 0027.
- Charging requires accounts, billing and taxes, which do not exist today and need their own ADR.
- If Enrick changes the range or the per-team or per-seat rule, this ADR is superseded by another,
  never deleted.
