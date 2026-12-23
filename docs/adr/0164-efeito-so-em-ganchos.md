# 0164. Effects only in hooks: useEffect out of the product

- Status: accepted
- Date: 2026-12-17
- Related: [0087](0087-contrato-do-projeto-e-confianca-para-muitos-agentes.md)

## Context

The web app had 170 calls to `useEffect` and `useLayoutEffect` in 77 files (plus 17 in the mobile
app). An effect demands nuance: a forgotten or extra dependency, a render loop, state copied from a
prop and kept in an effect, `biome-ignore` to silence the dependency check, and ordering patches.
Agents get this wrong often, and review catches only part of it. Teams that run thousands of agent PRs a
month reached the same way out: forbid the effect in product code and leave only a folder
of sanctioned hooks, each with a name that says what it is for. By the order of ADR 0087, the error
class disappears through the code and the check, not through review.

The survey of the 170 uses gave the patterns below. Some effects did two things (load and
patch with notices, listen and have a timer) and became two hooks, so the calls add up to more.

| Pattern | Hook | Calls after |
| --- | --- | --- |
| Load data from the API, with cancellation, reload on a workspace notice, every N seconds or after a typing pause | `useCarrega` | 73 |
| Subscribe to a DOM event (keyboard, click outside, scroll, `storage`, `hashchange`, custom event) | `useEvento` | 24 |
| Sync a system outside React | one hook per system: `useMandaParaOApp`, `useAcoesNaJanela`, `useMudancasDoComputador` (app bridge); `useVagaDoMascote`, `useReacoesDoMascote`, `useGestosDoMascote`, `useReacaoPedida`, `usePonteiroNoElemento` (mascot); `useTelaVnc`, `useMiniaturaDaTela` (remote screen); `useEstiloNaPagina`; `useVoltaNoEndereco`, `useRotaPelaHash`; `usePosicaoDoBalao`; `useAoAbrirConversa`, `useRolagemDaConversa`; `useTrocaDeRascunho`; `useWorkspaceDaRota` | 36 |
| Subscribe to workspace notices and patch the already loaded list | `useAvisos` | 11 |
| One-shot timer, scheduled time and interval | `useDepois`, `useAte`, `useIntervalo` | 20 |
| State that copies a prop or resets when something changes (should not be an effect) | `useQuandoMuda`, adjust in render | 9 |
| Focus and scroll after drawing | `useFoco`, `useRolaAte` | 7 |
| Mount and unmount (release the microphone, return focus, store the draft, release the hold button) | `useSoltaMicrofoneAoSair`, `useFocoDaJanela`, `useGuardaRascunhoAoSair`, `useEspera`, `useRelogio`, `useDicasDaPagina` | 11 |
| Field height, element size, visibility, media query | `useAlturaDoTexto`, `useAoRedimensionar`, `useVisivel`, `useMidia` | 7 |

## Decision

1. **Effects only in `apps/web/src/ganchos/`.** The `sem-useeffect` rule in `broto.json` blocks
   `useEffect(` and `useLayoutEffect(` (with or without `React.`) in `apps/web/src` and `apps/mobile/src`,
   outside that folder and tests. The id is lowercase because the contract only accepts ids like that.
2. **The hooks keep the newest function** (`useEffectEvent`). The caller does not list dependencies
   of what the function reads; it passes only the `chaves` that make the work start again (the workspace, the id).
   There is no more stale closure nor dependency `biome-ignore`.
3. **Each hook has the part that runs isolated and tested** (`assina`, `comecaCarga`, `comecaIntervalo`,
   `comecaDepois`, `comecaAte`, `mudou`, `ajustaAltura`), and a render test that checks that nothing
   touches the DOM during render.
4. **Derived state does not get a hook.** It becomes a calculation in render; when local state needs to
   restart because a prop changed, `useQuandoMuda` adjusts in the render itself (React's pattern of
   storing the previous value), or the screen uses `key`.
5. **No generic escape.** `useSincroniza`, `useSincronizaAntesDePintar`, `useAoMontar` and
   `useAoDesmontar` are `useEffect` under another name: if they were at hand, the next agent would use them
   for everything and the rule would lose its meaning. The shortest path must be the right one. That is why they
   live only in `ganchos/interno.ts`, as a piece for assembling the named hooks, and the rule
   `gancho-generico-so-em-ganchos` blocks importing `ganchos/interno` outside the folder. Each system
   outside React has its own hook, named for what it does (app bridge, mascot, remote screen,
   address, balloon, draft). Whoever needs a new pattern creates a hook like that, with a test.
6. **Module stores use `useSyncExternalStore`**, with no effect: delegation between agents and the server
   update state dropped the forced render counter.
7. **The mobile app stays in the ratchet.** It runs in another environment (React Native) and cannot
   import from the web app. It does not have a hooks folder yet, and the rule blocks new use there too; the 17
   old uses go away when its folder exists.

## Consequences

- The web app has no effect outside `ganchos/`; the rule's ratchet holds only the mobile app.
- 14 dependency `biome-ignore` for effects went away, and the `checagem-desligada` ratchet went down with them.
- The calendar (`DataEscolha`) went back to switching months with the previous and next month buttons: the
  old effect had the month in its dependencies and pulled it back to the month of the focused day.
- Consecutive taps on Broto (the angry gesture) keep counting after it freezes and comes back: the
  listener now stays on the box, which does not swap, and not on the mascot element, which remounts.
- The SSO draft only returns to the saved one when the saved one changes, and not on every workspace update.
- The new rules carry `exemplos` (`casa` and `naoCasa`). This branch's validator accepts the field but
  does not check the examples yet.
- Conversation scroll, field height and balloon position run before painting, as scrolling already did; the
  message fields stop flickering at the old height.
