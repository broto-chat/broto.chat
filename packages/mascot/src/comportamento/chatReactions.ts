const LAUGH = /(?:^|[^\p{L}])(?:k{3,}|(?:ha|he){2,}|(?:rs){2,}|hehe+)(?![\p{L}])|😂|🤣/iu
const PRAISE = /obrigad|valeu|[oó]timo trabalho|thank|great job|nice work|👏/iu

export const LONG_LIMIT = 400
export const REPEAT_TYPING_MS = 4000
export const STOP_TYPING_MS = 1500

export const hasLaugh = (text: string) => LAUGH.test(text)
export const hasPraise = (text: string) => PRAISE.test(text)

export function sendReaction(text: string, expression?: string): string {
  if (hasLaugh(text)) return 'ri'
  if (hasPraise(text)) return expression === 'fier' ? 'orgulhoso' : 'timido'
  if (text.length > LONG_LIMIT) return 'ouve-atento'
  return 'le-mensagem'
}

export const OPEN_EYES_MS = 600

export async function sendWithGesture(
  text: string,
  send: (t: string) => Promise<void>,
  react: (reaction: string) => void,
  expression?: string,
): Promise<void> {
  react(sendReaction(text, expression))
  try {
    await send(text)
  } catch (e) {
    react('ops')
    throw e
  }
}

export interface TypingOptions {
  reage: (reaction: string) => void
  acorda?: () => boolean
  set?: (f: () => void, ms: number) => unknown
  clear?: (h: unknown) => void
}

export function createTyping(op: TypingOptions) {
  const set = op.set ?? ((f, ms) => setTimeout(f, ms))
  const clear = op.clear ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>))
  let repeat: unknown
  let target: unknown
  let waking: unknown
  let enable = false
  const end = () => {
    enable = false
    clear(repeat)
    clear(target)
    clear(waking)
  }
  const schedule = () => {
    repeat = set(() => {
      if (!enable) return
      op.reage('acompanha-digitacao')
      schedule()
    }, REPEAT_TYPING_MS)
  }
  return {
    tecla() {
      if (!enable) {
        enable = true
        if (op.acorda?.()) waking = set(() => op.reage('acompanha-digitacao'), OPEN_EYES_MS)
        else op.reage('acompanha-digitacao')
        schedule()
      }
      clear(target)
      target = set(end, STOP_TYPING_MS)
    },
    para: end,
  }
}
