export const denied = (reason: string) => ({
  texto: `Blocked by the autonomy policy (${reason}). Do not try again or work around it; tell the person what was left missing.`,
  erro: true,
})

export function unapproved(decision: string, asksPerson: unknown) {
  if (decision !== 'expirou')
    return {
      texto: 'The person declined this action. Do not try again; say what was left missing.',
      erro: true,
    }
  return {
    texto: asksPerson
      ? 'Nobody has taken it yet. The request stays open in the conversation: when the person does it, you are called back here and continue from where you stopped. End your turn saying, in one line, what you expect from them; do not ask again.'
      : 'Nobody decided in 30 minutes. The request stays open: if the person decides later, you are called back. Say in one line that the action is waiting for their OK.',
    erro: true,
  }
}
