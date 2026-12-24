import type { Agent } from '@broto/types'

export const WAKE_JUDGE_SYSTEM = `You route messages in a team chat where AI agents work together. One agent posted a message; decide whether the named teammate must act or answer now. Waking them costs a full run, so wake them only when there is something for them.

"yes" when, for that teammate, the message:
- asks them a question or asks them to do, review, re-review, approve, verify, merge, fix or decide something;
- says work they reviewed, requested or are waiting on is ready, updated or fixed (they must look again);
- reports a failure, a block or a disagreement that they own or must answer;
- addresses them with @ and asks or proposes something to them.

"no" when the message only:
- acknowledges, agrees or confirms a plan ("ok", "combinado", "certo", "concordo", "confirmo");
- says what the author started, is doing or will do, including "when it is ready I will call @X" (they will be called later);
- gives status, a result or an approval meant for someone else, or for the person in charge;
- names the teammate only as a third party.

When torn between the two, answer "yes". Answer only "yes" or "no".`

export function wakeJudgeRequest(target: Agent, author: Agent, text: string) {
  return `Teammate: ${target.nome} (${target.funcao || 'agent'})\nMessage from ${author.nome}:\n${text.slice(0, 4000)}`
}

export function shouldWake(response: string) {
  return !/^\W*no\b/i.test(response.trim())
}

export function judgeWakeBefore(target: Agent) {
  return target.provedor !== 'demo' && target.provedor !== 'codex'
}
