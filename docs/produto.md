# The product and the design system

> Rename note (2026-12-10, #41): the product's main agent, formerly called Lia, is now called Seiva, so it is not confused with Lia from the development team. The history below was kept as it was.

Summary of the product decisions drawn from the references (team chat, Local Manager, Construct; see
[pesquisa/concorrentes.md](pesquisa/concorrentes.md)).

## Principles

1. **Agents are colleagues, not settings.** Each has a name, color, role and a direct
   conversation, like a person on the team. Configuring is a profile tab, not a separate screen.
2. **What needs you comes first.** Approvals and questions appear at the top of the list and on
   Home; nothing else competes for attention.
3. **Show the work without clutter.** The reply comes clean; the steps stay in "How I did it",
   closed by default.
4. **Local first.** One command brings everything up; the data lives in a folder; it works without a key
   (demo mode) and with Ollama without the cloud.
5. **Minimalism with role color.** Color says the state; the rest is neutral (graphite).
6. **Never state what is not known.** In the trace, if the server does not know who started the action, it stays `nao_registrado`; it never becomes "person". The "meta" initiator is not filled in yet, because no meta event records the trace today.

## How agents work on their own

broto.chat follows the premises of always-on agents, for any provider (see
[pesquisa/agentes-sempre-ligados.md](pesquisa/agentes-sempre-ligados.md)):

- **Everything that wakes an agent goes through its inbox**, without repeats and in batches; one
  job per agent at a time (ADR 0017).
- **Context stays cheap**: stable system in the cache, memory and brain as an index, the rest
  on demand (ADR 0018).
- **Real autonomy without releasing everything**: automatic mode has a verifier that blocks
  what is dangerous, and the agent looks for another path (ADR 0018).
- **Long work crosses sessions** with a plan, a diary and an item done only after being checked
  (ADR 0018).
- **A routine with nothing new says nothing.**
- **Conversation scope**: each conversation shows what the agent can and cannot touch in it, with the
  reason (turned off on the agent, removed in this conversation, unreadable scope). The conversation only reduces the
  access the agent already has; widening goes through the approval card and never goes beyond the agent's
  access. Whoever reduced it can undo it from the screen for 10 seconds. If the reductions cannot be
  read, the most restrictive applies: no group; invalid access stored in a group counts as none.

## Colors by role

| Role | Use | Never for |
|---|---|---|
| `atencao` (gold, the Broto's color) | needs you, the Broto itself | regular buttons, decorative highlights |
| `principal` (light on dark) | main button, send, allow | state |
| `acento` (blue) | what you wrote (your bubble), selection, links | state |
| `aoVivo` (blue) | working now, mentions | done |
| `pronto` (green) | done, approved | |
| `risco` (orange) | risky action waiting | error |
| `erro` (red) | failed, rejected | warning |
| `ia` (violet) | model, the agent's brain | |
| `agendado` (cyan) | routines and follow-ups | |

The values live in `packages/tokens`, with a dark (default) and a light theme. The source of truth is
`src/index.ts`; `tokens.css` repeats the same values as CSS variables, and a test checks both.

- **Graphite does almost everything**: `moldura` is the darkest border around, `fundo` and `superficie` are the
  content card, and the bubbles sit on top. Blue (`acento`) is what you write and choose;
  gold belongs to the Broto and to what needs you.
- **Lines**: `linha` is for dividers, always lighter; `linhaCampo` is the border of fields, selection and
  checkboxes, and passes 3:1 on all backgrounds.
- **Broto color** (`broto`): the mascot's and the logo's, the same in both themes.
- **Agent colors**: the mascot's 13, in its order (`coresDoBroto`, same as `src/motor/cores.ts`
  in the mascot repository). For each there are three tones: `corBroto`, the Broto's body, same as the
  mascot's; `corAgente`, the soft color for avatar, card, dot and sector or role chip; and
  `coresDeNome`, the color of the agent's name in the conversation. In dark the name uses the Broto's own color; in
  light, a darker tone of the same color, which passes 4.5:1 on all backgrounds (like the `atencao`
  text in light).
- **Mac notch** (`notch`): always black like the hardware, in both themes, and only the notch uses these
  colors (ADR 0039).
- **Workspace color** (`coresDoWorkspace`, `acentoDoTema`): see ADR 0066.

## Structure

The structure has a familiar layout and way of use, with our own code and identity (see ADR 0026, which replaces 0009). The look is its own: warm paper, the person's message highlighted and the accent only for focus:

- **Frame**: a darker background around everything. On top, the **tab bar**: collapse the
  list (⌘B), one tab per open conversation (Broto, name · role), + to open another (⌘K); on the
  right, the **agent's brain** (model and effort, switched there) and the panel (⌘.).
- **Page rail** (left), each icon with its name below: Conversations, Home, Inbox,
  Work, Team and Library; below, the Brotos of agents working now (amber when
  they wait for you), and at the bottom Settings and the team's Broto (team state and the account). Usage lives in
  Settings › AI and usage. The top tabs are for conversations only.
- **A single number** for "needs you" (open approvals and reviews): the same on the Inbox
  badge, on Home, in the team menu and in the Inbox filter. The rest is just a news dot.
- **One page, one header**: title, the page's sentence and the actions on the right; tabs right below
  (Work, Library, Store, agent profile). The same column on all pages.
- **Neutral cards**: state goes in a badge with an icon; amber is only for what waits for you, and green
  disappears from what simply worked.
- **Card** with rounded corners, and inside it:
  - **Conversation list**: search, + (new agent, new channel, ready-made agents), All / Unread,
    "Needs you" on top and the rest by activity. Each item: Broto, name, role as a
    badge, date and the last message (or the step it is doing). Collapsed, only the Brotos.
  - **Conversation**: your messages on the right, highlighted, the others' on the left on a neutral surface; in a channel,
    the Broto and the name in its color. Steps in a card that opens, files with download and open.
    At the bottom, stacked: "so-and-so needs you" (allow, reject, always allow),
    "Working" and the pill field (+, send or stop).
  - **Agent panel** (right): Broto with a pencil, name, role and how it works (saved on leaving
    the field); Brain; Appearance; Rules (permissions, memory, routines, computer), each one
    in a subpage of the panel itself.
- **Pages with their own navigation** (Store, Library, Work, Settings): menu on the left
  and a central column.
- **Phone** (below 64rem): one column; the rail becomes the bottom bar and the list opens from the
  menu. It is a phone layout, not the squeezed desktop.
- **Visual rules**: tables in messages scroll sideways instead of widening the conversation; state
  never by color alone (the usage bar also says it in text); what appears on mouse hover appears
  on keyboard focus too; a control without permission shows the value without inviting a click.

## Web measures and contrast

They apply to `apps/web/src/molde.css`:

- **Touch target**: on the phone, Approve and Reject of the open request take the full width,
  stacked, with a minimum height of 44px.
- **Field border**: input and textarea use `--linha-campo`, with 3:1 contrast on the background (WCAG
  1.4.11); hover and focus darken from it. Disabled goes back to `--linha`, because 3:1 does not
  apply to what cannot be touched. The controls (field, choice, calendar, clock, number,
  hint, wrong-field notice) are ours, nothing from the browser's drawing or autofill.
- **The summary on return never hides the conversation**: at most 45% of the window height, scrolling
  inside, with a shadow at the end only while there is more to scroll. With a pending request, the summary drops to
  25%: the "Needs you" comes first.
- **Field bottom line** (draft, failure): 12px, aligned with the start of the text, right after
  the + button. The 53px inset is the border (1) + the breathing room (8) + the + button (34) + the gap (8) + the
  text's breathing room (2).
- **Sideways scroll in view**: on the phone, tabs and subnavigation leave the last one half cut off, and the team
  strip fades at the right edge, to show there is more.
- **Wrap instead of cut**: on the monthly ceiling line, the text has a base of 180px; below that the
  line wraps, instead of the text shrinking and getting cut.
- **Mac app**: the top bar drags the window and leaves 84px on the left for the system
  buttons; buttons, links and fields inside it do not drag.
- **Disabled checkbox and radio** (`equipe.css`) keep the field border, because they are too small
  for the light line; the opacity of 0.55 applies to the control and the label together, as in
  fields.
- **Team on the phone**: below 64rem the team tables become cards and the columns scroll.
- **Windows high contrast** (`forced-colors`): the browser zeroes shadows and swaps backgrounds and
  borders for system colors. Surfaces that stand out only by shadow get an outline, and
  selections and focus marked only by shadow or background use `Highlight`; in pill fields the ring
  sits on the pill, not on the inner field. The outline does not affect layout and the light and dark themes do not
  change.

## Screens

| Screen | What it has |
|---|---|
| Agents | gallery with each agent's large Broto, state, brain and backup, filters, main one marked |
| Inbox | needs you (approve right there, review), @mentions, deliveries, brain notes that agents touched and failures; new ones marked, archive |
| Library | delivered files (search, filter by agent, pinned on top), skills (create, edit, use) and the team brain (notes with type, summary and sections, [[links]], agents' suggestions to review, health, rules and General and Development templates, export to Obsidian) |
| Store | ready-made agents, skills and apps to add |
| Home | quick request (goes to the main agent), skill shortcuts, the team in a strip, needs you, working now, deliveries, today's routines |
| Conversation | messages with approval cards (with the reason for the request), delivery, error and agent-to-agent request live; threads; @mention calls an agent in the channel |
| Agent | overview, instructions, memory, access by tool group and by app, autonomy (own or inherited mode, release for a while, rules and the effect), brain (provider, model, backup, main), computer (machine, live screen with take over and enlarge, files), routines |
| New agent | its own page: large Broto, color, personality, name, role, with what helps, model and ready-made suggestions below |
| Work | tasks on a board, routines and operation (the whole team at once: capacity in use, who does what and the queue) |
| Team | list, org chart, map, agent-to-agent requests (progress, response rate, average time, failures), sectors (with autonomy), governance and usage |
| Settings | general (theme, "How I did it"), autonomy (starting points, mode, rules by category, ceiling, validity of the ok request, how each agent stands), providers, apps (store with more than 40 apps and any MCP server; several accounts of the same app, reconnect, rename, extra headers, own OAuth app and region; who uses it and what each tool can do), machines (on this server, Docker, connected, VPS on DigitalOcean or Hetzner), vault (logins and keys), people (what each sees: the whole team, their sectors or only their agents), login and SSO (OIDC by domain, only through SSO, automatic sign-in, groups become roles and sectors), usage and cost (chart by day), audit, change history (undo), workspace (name, color and brand), bring and take the team; your account (pair phone, sessions); in the desktop app, this computer (permissions, who uses it, backups, notch and notch screens) and server (health, backup, HTTPS and disk) |
| Notch | in the desktop app: the right-hand agent's Broto at the top of the screen, with what needs you, its notices and a quick conversation (details in [apps/desktop](../apps/desktop/README.md#notch)) |

## The living Broto

Each agent is a Broto, and the Broto shows what is happening without needing text. Only the
broto-chat-mascot engine draws and animates (ADR 0052): the app decides when, never how.

- **Appearance:** each agent has a color (the mascot's 13) and a hat (none, Christmas beanie or witch
  hat), changed in Appearance. The resting face is automatic: on creation, the agent gets one of the
  least used on the team, among the ten that have their own temperament. Nobody picks it by hand.
- **Own schedule:** the agent's id is the Broto's seed, so each one blinks and looks around at
  its own pace; two agents never make the same gesture together.
- **State:** thinking, working, waiting for you, replied, failed and sleeping show on the
  Broto itself, on every screen.
- **Temperament:** each agent moves in its own way. It comes from the expression and the id, with nothing stored:
  how much it moves, which gestures it prefers, how much it cares about the mouse. Two "curious" agents
  look alike, but are not the same.
- **Idle gestures:** a single scheduler draws natural gestures (look, sway, yawn) at
  each Broto's pace, at most 2 at the same time. Nothing on a small Broto (under 24 px), still,
  off screen or with reduced motion. At night, more yawns.
- **Reactions to events:** what happens to the agent becomes a gesture from the catalog (message arriving,
  run starting, tool failing, request for ok, delivery, task done, error). All the
  agent's Brotos react together; an event overrides the idle gesture, and there is a minimum interval
  so it does not turn into a machine gun. On delivery and task done, one or two other Brotos take a peek.
- **Pointer:** resting the mouse over the card makes only that Broto react, according to its temperament.
  Only with a mouse, never on a touch screen.
- **Interaction:** the large Brotos (gallery, profile, conversation, team strip, empty states) stay
  attentive with the pointer over them, jump for joy on click, get more excited with each
  consecutive click and like petting (moving the pointer from side to side).
- **Conversation:** while you write, the agent's Broto looks at the field and pays attention; it
  thinks in a bubble with ellipses before replying; the empty conversation starts with a hello.
- **Sign-in:** the Broto looks at the field you are filling in, looks away from the password, gets sad at an
  error and waves when you get in.
- **Rail:** the logo's Broto summarizes the team: waiting for your ok, working, or sleeping at
  night.
- **Cost:** small Brotos (up to 40 px) draw without blur and at 30 frames; off screen they
  stop drawing. With reduced motion there are no jumps.

## What came from each reference

- **Local Manager:** agents as a gallery of large mascots, with personality and reactions; agent settings beside the conversation;
  backup models; usage with cost highlighted and a daily chart; store of ready-made agents.
- **Grok Bot:** a main agent that knows what the others did; skills called with `/`;
  per-agent memory you review; routines by schedule or by event (webhook); a name that already
  suggests the role when creating; suggested first requests; keyboard shortcuts (⌘/).
