export const PAGE_CAP = 2 * 1024 * 1024
export const API_CAP = 256 * 1024
export const CUT_NOTICE = '\n…(response cut at the read cap)'

export type BoundedBody = { text: string; cut: boolean }

export async function readBoundedBody(r: Response, cap: number): Promise<BoundedBody> {
  const declared = Number(r.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > cap) {
    await r.body?.cancel().catch(() => {})
    throw new Error(`response too large (${declared} bytes, the cap is ${cap})`)
  }
  if (!r.body) return { text: '', cut: false }
  const reader = r.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let total = 0
  let cut = false
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      const room = cap - total
      if (value.byteLength > room) {
        text += decoder.decode(value.subarray(0, room), { stream: true })
        cut = true
        break
      }
      total += value.byteLength
      text += decoder.decode(value, { stream: true })
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  if (!cut) text += decoder.decode()
  return { text, cut }
}
