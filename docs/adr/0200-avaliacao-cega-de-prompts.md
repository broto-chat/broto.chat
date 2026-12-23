# 0200. Blind evaluation of agent prompts and skills

- Status: accepted
- Date: 2026-12-21
- Related: 0091 (a fix becomes a rule), 0156 (independent verifier), 0053 (Claude accounts by
  login), 0085 (Broto bridge)

## Context

Changing the prompt of whoever runs commands, or a skill of Broto's agents, was decided by reading the
text. There was no way to tell whether the new version makes the agent work better. Teams that evaluate
agents at scale arrived at five precautions (`docs/pesquisa/metodologia-dune.md`, section 7): the
candidate does not know it is being evaluated, the judge is from another vendor, the A/B order is inverted, there are at least
two rounds, and adherence is checked in the trace, not in what the agent says about itself.

## Decision

1. **Pure logic in `packages/motor/src/avaliacao/cega/avaliacaoCega.ts`.** `avalia` receives the case,
   the two versions, the candidate and the judge as `Provedor` (the same interface as the engine), and returns the
   result. No network in the tests: candidate and judge are injected fakes.
2. **The five precautions, in the code and not in the discipline of whoever runs it:**
   - **Blind.** The candidate receives only the version as system text and the request. `avalia` refuses the
     case if the request, a tool, a tool response or a version says there is an
     evaluation (`denunciaAvaliacao`). The judge sees "Answer 1" and "Answer 2", never the name of the version.
   - **Another vendor.** The judge is from another vendor. From the same vendor, only with another model,
     marked in the result (see "Only with the Claude plan"). Same vendor and same model, `avalia`
     refuses.
   - **Inverted order.** Each round is judged twice, A first and B first. The round only has a
     winner if both judgments agree; a judge that prefers the first position gives a tie.
     The order in which the versions run also alternates between rounds.
   - **At least two rounds.** Asking for fewer runs two.
   - **Adherence in the trace.** The case says what the agent must do, in criteria over the tool
     calls: `usa` (with `antesDe`), `naoUsa` and `argumento` (a regex over a field). The agent's text
     does not count: saying it ran is not running.
3. **The case** is a JSON with `id`, `pedido`, `ferramentas` (name, description and parameters, as the engine
   sends them), `respostas` (what each tool returns; default "ok") and `adesao`. The tools do not
   really run: the candidate receives the case's response, up to 8 steps.
4. **The script `scripts/avaliacao.ts`** connects the real providers (`anthropic` and `openai`, with the
   keys from `packages/config`, and `claude-code`, with the plan login) and writes the result as JSON (default `prova/avaliacao.json`, outside
   git): when, case, versions, candidate, judge, each round with each side's adherence and the two
   judgments with the reason, the score and adherence as a percentage.

## Only with the Claude plan

The project owner has only the Claude subscription: no API key, no account with another vendor. As it
was, the evaluation did not run for them. So:

1. **Vendor `claude-code:<modelo>`**, for candidate and judge. It uses the engine's subscription provider
   (Claude Code in `claude -p`, with the plan login and without the key variables), found through the
   `CLAUDE_BIN` of `packages/config`. Use by program counts against the subscription's Agent SDK credit
   (ADR 0053): an evaluation spends from the plan.
2. **The trace stays real.** Claude Code runs its own loop and does not return the calls. The
   case's tools go to it by MCP: the evaluation starts a local HTTP server (`ponteDoCaso.ts`,
   only on 127.0.0.1, with a token), which lists the case's tools, answers with the case's `respostas`
   and records each call. That record is the adherence trace. Claude Code's own tools
   (terminal, files, web, subagents) stay off through the same path as the Broto bridge: it only
   reaches the case's tools. Candidate and judge run in an empty temporary folder; the judge receives
   a bridge with no tools, only the two answers. The tests use a fake bridge and provider.
3. **Judge from the same vendor, with another model.** It is the only way to judge with a single plan. The risk
   is the judge liking the house style. What holds it:
   - adherence is objective and does not go through the judge: it comes from the calls that reached the bridge;
   - the judge is another model, never the same as the candidate (same model is refused; `claude-code` and
     `anthropic` count as the same vendor);
   - the judge stays blind (sees "Answer 1" and "Answer 2") and the order stays inverted;
   - the result carries `juizDoMesmoFornecedor: true` and the summary warns that, in that case, adherence weighs
     more than the score.

## How to use

```sh
ANTHROPIC_API_KEY=... OPENAI_API_KEY=... bun scripts/avaliacao.ts \
  --caso packages/motor/src/avaliacao/cega/casos/confere-antes-do-pr.json \
  --a prompt-atual.md --b prompt-novo.md \
  --candidato anthropic:<modelo> --juiz openai:<modelo> --rodadas 2
```

- `--a` and `--b` are files with the system text of each version (the whole prompt of whoever runs
  commands, or the same prompt with the skill swapped).
- `--candidato` and `--juiz` are required, in the format `vendor:model` (`anthropic` or `openai`): the
  script does not pick a model on behalf of whoever runs it.
- Only with the plan: `--candidato claude-code:<modelo> --juiz claude-code:<outro-modelo>`, no key.
  If `claude` is not on the PATH, point `CLAUDE_BIN`. The 8 step limit does not apply here: the
  loop is Claude Code's.
- `OPENAI_BASE_URL` points to another address compatible with the OpenAI API, if the judge is another.
- Cost: per round, up to 8 candidate calls per version and 2 from the judge. Two rounds, about 36 requests.
- Read the score together with adherence: a version that wins with the judge but drops in adherence writes better and
  works worse.

## Consequences

- A prompt or skill change that claims to be better can bring the evaluation result in the PR.
- One case covers one behavior. New cases go in `casos/`, each with the adherence that proves the
  requested behavior.
- The judge is still a model: agreeing in both orders reduces position bias, not taste bias.
  Adherence is the deterministic part.
