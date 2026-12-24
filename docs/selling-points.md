# Selling points: how broto.chat makes agents do work you can trust

Source material for the landing page and the README. Every point here is shipped and has an ADR
behind it; keep it that way: a point goes in only after its pull request is merged, and a number
is updated when it changes.

## The promise

Many AI agents, working on the same codebase at the same time, delivering pull requests you can
merge. Not because the model is perfect, but because the work goes through the same checks a
senior team would demand, every time, without anyone having to remember them.

## The points

### 1. Each agent works in its own copy

Before changing code, an agent prepares its own branch and folder of the repository and removes it
after the pull request. Several agents on one repository never step on each other.

### 2. A contract the agents cannot argue with

Each project has a contract (`broto.json`): rules (patterns the code must not have, with how to fix
them) and gates (lint, typecheck, tests, whatever the project runs). An agent runs the contract
before saying it is done and before opening a pull request; the pull request only goes out with the
contract passing, and the agent fixes the cause instead of working around it. (ADR 0087)

### 3. Rules that prove themselves

Every rule carries examples of what it must catch and what it must leave alone, and the same engine
that enforces the rule proves the examples. A rule that does not do what it says does not get in.
(ADR 0087, ADR 0197)

### 4. Never worse than yesterday

The ratchet records how many old cases each file still has. The count can only go down: an existing
project adopts a rule without breaking on day one, and no new case gets in. (ADR 0087)

### 5. A fix becomes a rule, not a note

When a person corrects an agent and the correction holds for always, the agent turns it into a rule
of the contract, in a pull request the person reviews. The next agent cannot repeat the mistake.
The operations panel shows how many rules each project has and how that grew in the last 30 days:
each new rule is a repeated correction nobody has to make again. (ADR 0091)

### 6. Strong from the first rule

A client project's contract is born with the rules that hold in any codebase (no `any`, no disabled
checks, no zero timers, no loose TODO or `console.log`, no new comments, no file over 800 lines),
adapted to the project's language and with today's cases adopted by the ratchet. Its gates come from
the project's own check scripts (`package.json` scripts with the right package manager, `pytest` and
`ruff`, `go test` and `go vet`, `cargo test` and `clippy`, `make test`), and only the ones that pass
today: nothing goes red on day one. React projects are offered one more rule, effects only in named
hooks, for the person to turn on. (ADR 0196, ADR 0208, ADR 0212)

### 7. No repository left without a contract

The first time an agent works in a repository with no contract, it opens a separate pull request
that creates one, apart from the task. The person merges it or closes it, and broto remembers the
answer: it does not ask again. (ADR 0209)

### 8. A second agent checks the work

At confidence levels 2 and 3, a pull request only merges with the verdict of another agent: one that did
not write the code prepares a copy of the branch, runs the gates again, proves the behavior and reads
the diff without trusting the description. Pushing the code counts as authorship, so nobody verifies
their own work. (ADR 0092)

### 9. Agents say what they understood before working

Before long work, the agent restates the goal in its own words, in one sentence, so a
misunderstanding shows up before the run is spent on it. (ADR 0089)

### 10. Prompts are tested, not guessed

Changes to how agents are instructed go through a blind evaluation: two versions do the same task
with mock tools, a judge compares them in both orders without knowing which is new, and adherence is
read from what the agent actually did, not from what it says it did. It runs on a plain Claude
subscription. The first real run changed a decision: it showed the "restate the goal" sentence makes
agents stop instead of opening a pull request they had not checked. (ADR 0200, ADR 0089)

### 11. Built for many agents at once

Agents reserve ADR numbers instead of guessing the next one, share a list of known test failures so
nobody investigates the same failure twice, and name each screen by the project's function map.
(ADR 0089)

### 12. You stay in control

Risky actions stop and ask for approval, access is by tool group, and every action that writes is
recorded. (ADR 0014, ADR 0021)

## Proof: broto.chat is built this way

The product is developed by agents under its own contract. On 2026-12-23:

- 26 rules and 6 gates in its own `broto.json` (lint, typecheck, tests, package boundaries, secrets,
  bundle size), all required on every pull request.
- 201 public ADRs: every decision has its context and its why.
- 412 test files, including property tests that found 3 real bugs no example-based test had caught.
- The server's main file went from 8,558 lines to 425, and loose code comments from 2,499 to 269,
  each step held in place by a rule so it cannot come back.

## Short lines for the landing page

- Many agents. One codebase. Pull requests you can merge.
- Your agents follow your project's rules, and every correction becomes a new one.
- A second agent checks the work before it merges.
- Never worse than yesterday: the code can only get better.
- Prompts tested like code.
