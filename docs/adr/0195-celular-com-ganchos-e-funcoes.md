# 0195. Mobile app with its own hooks and folders by function

- Status: accepted
- Date: 2026-12-19
- Related: 0164 (effect only in hooks), 0157 and 0167 (folder structure and web by function), 0112 to
  0116 (mobile app)

## Context

ADR 0164 removed `useEffect` from the web and left the mobile app (`apps/mobile`, Expo and React Native) on the
ratchet, with 18 uses in 9 files: it cannot import the web hooks (boundaries) and had no
hooks folder. The mobile app also did not follow the ADR 0157 structure: screens in `app/`, pieces in
`ui/` and the rest in `lib/`, with no folder rule. Whoever copies the mobile app copied the old pattern (#745).

## Decision

### Own hooks

An effect on mobile only in `apps/mobile/src/ganchos/`, with the same design as the web: hooks named by
what they do, which keep the newest function (`useEffectEvent`) and receive only the keys that restart the
work; the part that runs in isolation (`comecaCarga`, `comecaIntervalo`, `comecaDepois`, `comecaPulso`,
`entraNosQuadros`) is tested alone, and a render test checks that nothing runs during render.
`useAoMontar` and `useSincroniza` live in `ganchos/interno.ts`, blocked from outside by the rule
`gancho-generico-so-em-ganchos`, which now applies to mobile.

| Before | Hook |
| --- | --- |
| Load from the server (Inbox when approvals change, agent jobs, hat photos) | `useCarrega`, `useFotosDoChapeu` |
| Photo of the agent screen every 2 s | `useIntervalo` (with immediate start and keys) |
| Root: start the session, hide the splash, listen to taps on notices | `useComecaOApp`, `useEscondeAAbertura`, `useToquesDosAvisos` |
| Open the conversation and drop Broto's typing | `useAoAbrirConversa`, `useDigitacao` |
| Skeleton pulse, send button spring, menu entrance | `usePulso`, `useMolaAte`, `useTransicaoAte` |
| Mascot: per-frame clock, configuration, reactions, gestures, looking around the room, requested reaction | `useQuadrosDoMascote`, `useConfiguracaoDoMascote`, `useReacoesDoMascote`, `useGestosDoMascote`, `useDepois`, `useReacaoPedida` |

- The mascot's per-frame loop left `ui/Broto.tsx` for `ganchos/quadros.quente.ts`: the suffix puts the
  file under the rule `alocacao-no-quadro`, and the `remendo-de-ordem` exception (the legitimate
  `requestAnimationFrame`) now points to it. What enters and leaves the loop is the hook, in a file without the suffix.
- `lib/chapeus.ts` kept only the lookup (`fotosDoChapeu`); the hat state on screen belongs to the hook.
- The tests all run in one `bun test` process, and the first `mock.module('react-native')` fixes
  which names the module exports; the following ones only swap the values. So every `react-native`
  mock in the mobile tests declares the same keys (`Platform`, `AppState`, `Animated`), otherwise the test
  breaks depending on file order.
- The render tests use `react-dom/server`, which was already a mobile dependency; only the
  development `@types/react-dom` was added, at the same version as the web.

### Folders by function

Mobile follows the web folders (ADR 0167), with the same names, in small PRs, by `git mv` without
changing logic.

1. `cliente/`: what talks to the server or keeps durable state (`api`, `estado`, `sessao`, `cofre`,
   `aoVivo`, `avisos`, `chapeus`, pairing `link` and `rotaDoAviso`), with the tests.
2. `primitivas/`: all of `ui/`, which was already a piece without data (`Botao`, `Texto`, `Vidro`, `Pressionavel`,
   `tema`, `escala`, `ritmo`, the Broto and company). Two adjustments, as on the web, so the primitive does not read the
   client, without changing what appears:
   - The mascot's live state (reactor, scheduler, awake, peek) went to
     `primitivas/brotoVivo.ts`. The part that read the state (the mascot's events at each notice) went to
     `casca/mascoteNoEstado.ts`: the session exposes `ligaReacoes(f)`, called at the same point and with the same
     notice as before, and the root connects the two on load.
   - The Broto gets the hat photo lookup from a context, `FotosDoChapeu`, which the root fills with
     the client's `fotosDoChapeu`. Without the context (tests), there is no photo, as without a server.
   - The mascot hooks receive the reactor and the scheduler as parameters, as on the web, so the hook does not
     import a primitive.
3. `funcoes/<funcao>/`: one folder per screen (`inicio`, `caixa`, `conversa`, `agentes`, `agente`,
   `tarefas`, `tarefa`, `tela`, `ajustes`, `entrar`, `menu`), with what only it uses (the conversation's
   `agrupa`). expo-router finds the screens by the files in `app/`, so `app/` stays, with only thin routes:
   each one re-exports the screen of its function (`export { default } from '@/funcoes/caixa/Caixa'`).
4. `casca/`: the root (`Raiz.tsx`, which was the `_layout`: the screen stack, the splash, the session, the taps
   on notices and the hat photos context) and the mascot's link to the state. The `_layout` in
   `app/` re-exports the root.

There was no `comum/`: no piece with data is used by more than one screen. When there is, it goes there,
as on the web.

### Rules

- The folder rules of ADR 0157 apply to mobile in `REGRAS_DE_PASTA`, with the suffix
  `-no-celular`: a function does not import a function, the shell or `app/`; a primitive does not import client, function,
  `comum/`, shell or `app/`; client and hooks do not import a screen; `comum/` does not import a function; the
  shell does not import a function. The new rule `rota-so-importa-funcao-e-casca` blocks `app/` from importing
  client, primitives, `comum/` and hooks, and the test `scripts/rotas-do-celular.test.ts` checks that
  each route is one line that re-exports its function (`index` is `inicio`) and that the `_layout` re-exports the
  shell. Empty ratchets.
- Mobile imports through the `@/` shortcut (`tsconfig`), which the folder boundary did not read: it only followed relative
  imports. It now resolves the shortcut per app (`ATALHOS_DE_IMPORT`).
- The `fora-da-estrutura` rule covers `apps/mobile/src`: only `app/`, `funcoes/`, `cliente/`,
  `primitivas/`, `comum/`, `ganchos/` and `casca/`. What Expo requires at the app root (`expo-env.d.ts`,
  `app.config.ts`) stays outside `src` and the rule.

## Consequences

- The `sem-useeffect` ratchet is empty, and the rule's message points to the mobile folder.
- The conversation, the agent and the Inbox keep asking the server for the same things at the same times; an answer that
  arrives after leaving the hat screen is not used, as before.
