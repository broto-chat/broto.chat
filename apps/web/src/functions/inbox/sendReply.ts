export type ReplyResult = 'sent' | 'failed' | 'ignored'

export async function sendReply(
  sending: { current: boolean },
  text: string,
  send: (text: string) => Promise<unknown>,
): Promise<ReplyResult> {
  const clean = text.trim()
  if (!clean || sending.current) return 'ignored'
  sending.current = true
  try {
    await send(clean)
    return 'sent'
  } catch {
    return 'failed'
  } finally {
    sending.current = false
  }
}
