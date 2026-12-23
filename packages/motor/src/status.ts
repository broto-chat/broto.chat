const PARADO =
  /\b(continua|continuam|continuo|segue|seguem|sigo|ainda|permanece|permanecem|still|remains?|remaining|continues?)\b[^.!?\n]{0,50}?\b(parad[oa]s?|esperando|aguardando|travad[oa]s?|bloquead[oa]s?|sem resposta|sem retorno|fora do ar|sem acesso|igua(l|is)|na mesma|pendentes?|desligad[oa]s?|caíd[oa]s?|sem previsão|stuck|blocked|waiting|unchanged|still down|unavailable|the same|pending|offline)/i
const NADA_NOVO =
  /\b(nada mudou|não mudou nada|nada de novo|sem novidades?|nenhuma novidade|mesma situação|tudo igual|nada novo|nothing changed|no change|no news|no updates?|nothing new|no new information|same as before)\b/i
const SINAL_DE_QUE_ANDOU =
  /\b(pront[oa]s?|terminei|terminou|conclu[ií]|abri|aberto|mergead[oa]|voltou|voltaram|resolvid[oa]|resolvi|consegui|funcionou|passou|passaram|subiu|corrigi|achei|descobri|mudou para|agora (está|esta|dá|da)|ready|done|finished|completed|opened|merged|back up|resolved|fixed|worked|passed|found|figured out|changed to|now (is|works|passes)|PR #?\d+)\b/i

export function ehStatusSemNovidade(texto: string): boolean {
  const t = texto.trim()
  if (!t || t.length > 700) return false
  if (SINAL_DE_QUE_ANDOU.test(t)) return false
  return PARADO.test(t) || NADA_NOVO.test(t)
}
