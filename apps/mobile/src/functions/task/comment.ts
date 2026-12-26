export async function sendComment<T>(
  text: string,
  setDraft: (next: (current: string) => string) => void,
  send: (text: string) => Promise<T>,
) {
  setDraft(() => '')
  try {
    return await send(text)
  } catch (e) {
    setDraft((current) => (current ? `${text} ${current}` : text))
    throw e
  }
}
