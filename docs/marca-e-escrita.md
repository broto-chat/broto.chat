# Brand, mascot and writing

Complements [produto.md](produto.md) (colors by role, screen structure, the living Broto). Here
live the brand's story, the mascot's rules in the product and how broto.chat writes.

## The brand

broto.chat is the brand; the **Broto** is the mascot: a six-petal glass flower, animated, with
small 3D turns. The default color is **gold**. It is each agent's avatar and shows the state without
text. The interface around it is neutral (graphite), so the Broto and what needs you stand out.

### How we got here

1. The mascot went through a felt plush, a voxel cat and a blue glass icon.
2. In December 2026 it became the six-petal glass flower. It is the final shape. Clothes
   were left out; hats came in as 3D models that follow each gesture and gaze without covering
   the eyes. In broto.chat, today, the Christmas beanie and the witch hat (`CHAPEUS_BROTO`).
3. Gold won because the yellow Broto looks like a little star. There was an idea to rename it with an astronomy
   theme; the name Broto stayed.
4. The brand was born from an identity study for an "AI employee with its own computer" product
   (see [pesquisa/concorrentes.md](pesquisa/concorrentes.md)). The name and the mascot are
   trademarks and stay outside the code license ([NOTICE](../NOTICE)).

### Icon and logo

- **App icon** (Mac, Windows, Linux, iOS and Android): the Broto peeking, tilted, coming out from
  under the graphite plate (ADR 0125). Sources in `apps/desktop/recursos/` and `apps/mobile/assets/`.
- **Logo with the name:** the Broto peeking next to "broto.chat" in Inter weight 500, with "chat" in
  gray and the dot shaped like a Broto, in gold (ADR 0127). Two versions in
  [marca/](marca/): `broto-chat-escuro.svg` (for a dark background) and `broto-chat-claro.svg` (for a
  light background, with a deeper gold).
- **Logo without the name:** the whole Broto, front-facing, on the plate or on its own.

## The mascot in the product

- **Where the drawing lives:** [broto-chat-mascot](https://github.com/enrick-dev/broto-chat-mascot),
  with its own engine in `src/motor/` (read the `docs/motor.md` there). Here it comes in as the Web
  Component `<broto-pet>`, including in the desktop app's welcome.
- **Engine rules:** no Vue, no DOM, no clock; the eye never grows when turning; saccades are
  jumps; blinks and saccades with a fixed seed (two Brotos make the same gestures).
- **In broto.chat:** each agent picks a color (`coresDoBroto` in `packages/tokens`) and a resting
  expression. Reactions, states and drawing cost are in [produto.md](produto.md#the-living-broto).
- **Gold belongs to the Broto and to what needs you.** Never on a regular button, never as a text color
  on a light background.
- **Our own code.** The mascot references (bloub, Blobatar) inspired ideas; the engine and the
  drawing are ours. The animated page in the mascot repository came from bloub (MIT) and keeps the
  French comments.

## Interface

- Colors, fonts, radii and spacing only from `packages/tokens`. Inter in the interface, JetBrains Mono in
  code; spacing in multiples of 4.
- **Our own components on every screen.** No select, checkbox, radio, date or other browser
  control with the default look.
- One breakpoint only, 64rem: below it, one column, and the rail becomes the bottom bar.
- Dark theme is the default; the light one has to work the same.

## How broto.chat writes

It applies to the interface text, the documents and the agents' replies. For the agents, the
rule is in the system prompt of every run (`COMO_ESCREVER` in `packages/motor/src/motor.ts`).

- The language is English. The interface is translated with i18n (English is the source, `pt-BR`
  and others are catalogs), and agents answer in the language of the person (`pessoa.idioma`).
- Short, direct sentences, like a coworker.
- **No em dash (—).** A period or a comma in its place.
- No bold on every line and no list for a single thing.
- When the person has already decided, do it. Do not repeat the plan or ask for the same confirmation again.
- At most one question per message, and only about what blocks and has no reasonable default.
- If a tool or permission is missing, say which and what the person can do. Never invent a menu,
  button or setting that does not exist.
- Do not look at the person's folders outside the agent's own without being asked, nor mention projects seen in passing.

### Agent names

An agent has a **person's name**, short and subtle: Lia, Tutu, Max. What it does goes in "role", not in the
name ("Dev SIM 1" is a role disguised as a name).

- The suggestion list is `NOMES_DE_AGENTE` and `sugereNomes` returns the ones the team does not use yet
  (`packages/tipos/src/gestao.ts`). The app shows the suggestions when creating an agent.
- `problemaDoNome` rejects a name with a number, with more than two words, with more than 14 letters or that
  is a role (dev, agent, bot and the like). The right-hand agent gets the rejection with suggestions.

The rule came from a real conversation in which the main agent wanted to create "Dev SIM 1" and "Dev SIM 2".
