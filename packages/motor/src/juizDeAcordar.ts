import type { Agente } from '@broto/tipos'

export const SISTEMA_JUIZ_DE_ACORDAR = `You route messages in a team chat where AI agents work together. One agent posted a message; decide whether the named teammate must act or answer now. Waking them costs a full run, so wake them only when there is something for them.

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

export function pedidoDoJuizDeAcordar(alvo: Agente, autor: Agente, texto: string) {
  return `Teammate: ${alvo.nome} (${alvo.funcao || 'agent'})\nMessage from ${autor.nome}:\n${texto.slice(0, 4000)}`
}

export function deveAcordar(resposta: string) {
  return !/^\W*no\b/i.test(resposta.trim())
}

export function julgaAntesDeAcordar(alvo: Agente) {
  return alvo.provedor !== 'demo' && alvo.provedor !== 'codex'
}
