const STOPPED =
  /\b(continua|continuam|continuo|segue|seguem|sigo|ainda|permanece|permanecem|still|remains?|remaining|continues?)\b[^.!?\n]{0,50}?\b(parad[oa]s?|esperando|aguardando|travad[oa]s?|bloquead[oa]s?|sem resposta|sem retorno|fora do ar|sem acesso|igua(l|is)|na mesma|pendentes?|desligad[oa]s?|caíd[oa]s?|sem previsão|stuck|blocked|waiting|unchanged|still down|unavailable|the same|pending|offline)/i
const NOTHING_NEW =
  /\b(nada mudou|não mudou nada|nada de novo|sem novidades?|nenhuma novidade|mesma situação|tudo igual|nada novo|nothing changed|no change|no news|no updates?|nothing new|no new information|same as before)\b/i
const WALKED_SIGNAL =
  /\b(pront[oa]s?|terminei|terminou|conclu[ií]|abri|aberto|mergead[oa]|voltou|voltaram|resolvid[oa]|resolvi|consegui|funcionou|passou|passaram|subiu|corrigi|achei|descobri|mudou para|agora (está|esta|dá|da)|ready|done|finished|completed|opened|merged|back up|resolved|fixed|worked|passed|found|figured out|changed to|now (is|works|passes)|PR #?\d+)\b/i

export function isStatusWithoutNews(text: string): boolean {
  const t = text.trim()
  if (!t || t.length > 700) return false
  if (WALKED_SIGNAL.test(t)) return false
  return STOPPED.test(t) || NOTHING_NEW.test(t)
}
const ONLY_ON_CHANGE =
  /(?<!\p{L})(só|somente|apenas)(?!\p{L})[^.!?\n]{0,60}?(?<!\p{L})(se|quando|caso)(?!\p{L})|(?<!\p{L})(avis|cham|fal|alert|notific)\p{L}*[^.!?\n]{0,60}?(?<!\p{L})(se|quando|caso)(?!\p{L})|(?<!\p{L})(se|quando|caso)(?!\p{L})[^.!?\n]{0,60}?(?<!\p{L})(avis|alert|notific)\p{L}*|\bonly (if|when)\b|\b(let me know|tell me|message me|ping me|alert me|notify me)\b[^.!?\n]{0,60}?\b(if|when|whenever)\b|\b(if|when|whenever)\b[^.!?\n]{0,60}?\b(let me know|alert|notify)\b|(?<!\p{L})(novidades?|o que mudou|what changed|what's new|news|changes)(?!\p{L})/iu
const CURRENT_PICTURE =
  /(?<!\p{L})(como (está|estão|esta|estao|anda|andam|vai|vão)|status|situação|quadro (completo|atual)|retrato|resumo|relatório|how (is|are)|how [^.!?\n]{0,40}?(is|are) (doing|going)|report|summary|state of)(?!\p{L})/iu

export function asksForFullStatus(instruction: string): boolean {
  return CURRENT_PICTURE.test(instruction) && !ONLY_ON_CHANGE.test(instruction)
}

export function routineAsksForFullStatus(routine: { quando: string; instrucao: string } | null): boolean {
  return Boolean(routine && routine.quando !== 'once' && asksForFullStatus(routine.instrucao))
}
