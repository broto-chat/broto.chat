# Cost and model of the broto.chat cloud

Research for issue #32. Only reading public prices and the code, nothing implemented.
It serves for Enrick to decide how (and whether) broto.chat offers its own cloud. Prices
checked on 2026-12-11, before tax, each in the source's currency.

## Starting point

- A broto.chat installation is one Bun process with a SQLite database and the agents' folders
  on a single volume (`docker-compose.yml`, README). There is no Postgres or Redis to pay for separately.
- The AI model is not in the bill: the person uses their own key (or Ollama, or demo
  mode). The token cost is theirs, directly with the provider.
- What weighs is the agents' machine (ADR 0010). Terminal and files only is light. With a screen, each
  agent runs Xtigervnc, openbox and its own Chrome, and we count around 1 GB of RAM per
  agent with an active screen (our estimate, to be measured in the first real test).
- The `nuvem` provider already exists (ADR 0011): broto.chat creates a VPS in the person's account at
  DigitalOcean or Hetzner. For us, this mode costs zero.

## Reference prices

| Provider | Plan | vCPU | RAM | Disk | Price/month |
|---|---|---|---|---|---|
| Hetzner (Helsinki) | CPX12 | 1 | 2 GB | 40 GB | € 9.99 |
| Hetzner (Helsinki) | CPX22 | 2 | 4 GB | 80 GB | € 16.99 |
| Hetzner (Helsinki) | CPX32 | 4 | 8 GB | 160 GB | € 30.49 |
| Hetzner (Helsinki) | CPX62 | 16 | 32 GB | 640 GB | € 110.99 |
| DigitalOcean | Basic 2 GB | 1 | 2 GiB | 50 GiB | US$ 12 |
| DigitalOcean | Basic 4 GB | 2 | 4 GiB | 80 GiB | US$ 24 |
| DigitalOcean | Basic 8 GB | 4 | 8 GiB | 160 GiB | US$ 48 |
| Fly.io (iad) | shared-cpu-2x 2 GB | 2 | 2 GB | separate volume | US$ 13.39 |

Details that change the bill:

- Hetzner: in Germany (FSN1/NBG1) the same plan costs a little more (CPX12 € 11.99). Several
  plans show up as "currently unavailable" in some regions. Included traffic of 20 TB
  in the EU. There is no region in Brazil; the closest is Ashburn (USA), with another price table.
- DigitalOcean: per-second billing since 2026-01-01. Weekly backup costs 20% of the droplet, and
  daily 30%.
- Fly.io: bills per second and has volume at US$ 0.15/GB/month, extra RAM at US$ 6/GB/month and egress at
  US$ 0.02/GB in North America and Europe. A stopped machine pays only for the disk, which suits
  agents that sleep.

Sources: [Hetzner Cloud](https://www.hetzner.com/cloud/),
[Hetzner Regular Performance](https://www.hetzner.com/cloud/regular-performance/),
[DigitalOcean Droplets](https://www.digitalocean.com/pricing/droplets),
[Fly.io pricing](https://fly.io/docs/about/pricing/).

## Cost per customer in three scenarios

One VPS per customer, with server and machine together. The DigitalOcean column with backup adds the
20% for weekly backup. Fly.io adds the volume (20, 40 GB).

| Scenario | What runs | Hetzner | DigitalOcean | DigitalOcean + backup | Fly.io |
|---|---|---|---|---|---|
| A. A single person | 3 agents, no screen | € 9.99 (CPX12) | US$ 12 | US$ 14.40 | US$ 16.39 |
| B. Small team | 8 agents, 2 with a screen | € 16.99 (CPX22) | US$ 24 | US$ 28.80 | US$ 31.39 |
| C. Company | 20 agents, 6 with a screen | € 30.49 (CPX32) | US$ 48 | US$ 57.60 | no shared plan with 8 GB |

Shared server: a CPX62 (€ 110.99, 32 GB) with 4 GB reserved for the system fits about 14
customers of scenario A, or € 7.93 per customer. The saving over the dedicated VPS (€ 9.99) is
small and costs isolation, as the risks section shows.

Left out of the bill: domain and TLS (Let's Encrypt, no cost), transactional email, off-VPS nightly
backup, monitoring and our support time.

## Billing models

| Model | How it works | For | Against |
|---|---|---|---|
| Per account (workspace) | fixed monthly price, with an agent limit | simple to explain; our cost is predictable because each account is a VPS | whoever has few agents subsidizes whoever has many |
| Per agent | price per active agent | follows the cost when there is a screen | punishes whoever creates small agents, and the product wants teams of agents |
| By usage | machine hours, screen hours, GB | fair and follows the real cost | unpredictable bill for the person; requires metering and invoicing we do not have |
| In the person's account (ADR 0011) | broto.chat creates the VPS in their account; we do not charge for infrastructure | zero cost for us, their data, already in the code | requires the person to have an account and key at the provider |
| Hybrid | per account with an allowance, plus screen as an add-on | covers the screen cost without punishing light agents | two things to explain |

## Isolation between customers

- VPS per customer: each one's database, secret (`BROTO_SECRET`) and folders live on another
  machine. A scope error in the code does not leak data between customers, because there is no other customer
  there. It fits SQLite and "local first".
- Container per customer on a large server: cheaper per customer, but the kernel is the same, and the
  agents' Chrome browses the internet. It requires a seccomp profile, a non-root user, memory
  and network limits, and a failure in the container exposes the neighbors.
- A single server with several workspaces: the code already separates by workspace, but everything depends on
  no API path forgetting the filter. It is the riskiest model for an open repository.

## Risks

- The screen is the cost that grows. A customer with many screen agents leaves the plan in weeks.
  It needs a limit of screen agents per plan and suspending the screen of idle ones.
- Abuse: agents that browse and run commands on a VPS of ours can send spam or attack. The IP is
  ours and the provider can suspend the whole account. It is worth limiting egress (ports 25 and 465) and having
  terms of use.
- Latency and data: Hetzner and DigitalOcean have no region in Brazil. From Maceió, Europe
  is about 200 ms away. For Brazilian customers' personal data, LGPD asks for a legal basis for
  international transfer; whoever decides the text is legal counsel, not this research.
- Plan unavailability: Hetzner shows sold-out plans in some regions. The cloud provider
  needs to try another region or plan.
- Support: with a VPS per customer, updating 100 VPSs is 100 updates. Before our own cloud,
  we lack automatic VPS updates and a panel of ours that shows each one's version.
  (Update: each VPS updates itself since ADR 0058. The panel with every version
  is still missing.)

## Recommendation

1. Now: keep only the "in the person's account" mode (ADR 0011) and run the first test with a real
   VPS, which has been pending since the ADR. Zero cost for us and it measures real RAM per agent
   with a screen.
2. When there is our own cloud: one VPS per customer on Hetzner (Helsinki), billing per account with
   an agent allowance and the screen as an add-on (hybrid model). By the numbers above, the cost floor
   is € 9.99 (no screen) and € 16.99 (team with 2 screens) per customer, plus backup.
3. Do not do multi-customer on a single server, because of the isolation risk in open code.

What is left for Enrick to decide: whether broto.chat will have its own cloud, in which region (Europe
cheaper or Brazil closer) and the sale price. That decision becomes an ADR when made.
