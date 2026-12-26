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
const words = (list: string[]) => new RegExp(`(?<!\\p{L})(${list.join('|')})(?!\\p{L})`, 'iu')
const EVEN_WHEN = /(?<!\p{L})(mesmo (se|quando|que|caso)|even (if|when|though))(?!\p{L})/giu
const CONDITION = words([
  'se',
  'caso',
  'quando',
  'só',
  'somente',
  'apenas',
  'a menos que',
  'a não ser',
  'if',
  'unless',
  'when',
  'whenever',
  'only',
])
const ASKS_SILENCE = words([
  '(não|nao|nunca|nem)( \\p{L}+){0,2} (diga|fale|responda|mande|envie|poste|publique|escreva|precisa)\\p{L}*',
  'sil[êe]nci\\p{L}*',
  'calad[oa]',
  'quiet\\p{L}*',
  'silent\\p{L}*',
  "(do not|don't|don’t|never|no need to)( \\p{L}+)? (reply|respond|answer|post|send|say|message|write)",
])
const WATCHES = words([
  'vigi\\p{L}*',
  'monitor\\p{L}*',
  'fique de olho',
  'avis\\p{L}*',
  'alert\\p{L}*',
  'notifi\\p{L}*',
  'me cham\\p{L}*',
  'watch\\p{L}*',
  'keep an eye',
  'let me know',
  'ping me',
])
const ONLY_NEWS = words(['novidades?', 'o que mudou', 'what changed', "what's new", 'news', 'changes'])
const CURRENT_PICTURE =
  /(?<!\p{L})(como (está|estão|esta|estao|anda|andam|vai|vão)|status|situação|quadro (completo|atual)|retrato|resumo|relatório|how (is|are)|how [^.!?\n]{0,40}?(is|are) (doing|going)|report|summary|state of)(?!\p{L})/iu

export function asksForFullStatus(instruction: string): boolean {
  const asked = instruction.replace(EVEN_WHEN, ' ')
  return (
    CURRENT_PICTURE.test(asked) && ![CONDITION, ASKS_SILENCE, WATCHES, ONLY_NEWS].some((r) => r.test(asked))
  )
}

export function routineAsksForFullStatus(routine: { quando: string; instrucao: string } | null): boolean {
  return Boolean(routine && routine.quando !== 'once' && asksForFullStatus(routine.instrucao))
}
