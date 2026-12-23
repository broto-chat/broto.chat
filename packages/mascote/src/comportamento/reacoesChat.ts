const RISO = /(?:^|[^\p{L}])(?:k{3,}|(?:ha|he){2,}|(?:rs){2,}|hehe+)(?![\p{L}])|😂|🤣/iu
const ELOGIO = /obrigad|valeu|[oó]timo trabalho|thank|great job|nice work|👏/iu

export const LIMITE_LONGA = 400
export const REPETE_DIGITACAO_MS = 4000
export const PARA_DIGITACAO_MS = 1500

export const temRiso = (texto: string) => RISO.test(texto)
export const temElogio = (texto: string) => ELOGIO.test(texto)

export function reacaoDoEnvio(texto: string, expressao?: string): string {
  if (temRiso(texto)) return 'ri'
  if (temElogio(texto)) return expressao === 'fier' ? 'orgulhoso' : 'timido'
  if (texto.length > LIMITE_LONGA) return 'ouve-atento'
  return 'le-mensagem'
}

export const ABRE_OLHOS_MS = 600

export async function enviaComGesto(
  texto: string,
  envia: (t: string) => Promise<void>,
  reage: (reacao: string) => void,
  expressao?: string,
): Promise<void> {
  reage(reacaoDoEnvio(texto, expressao))
  try {
    await envia(texto)
  } catch (e) {
    reage('ops')
    throw e
  }
}

export interface OpcoesDigitacao {
  reage: (reacao: string) => void
  acorda?: () => boolean
  set?: (f: () => void, ms: number) => unknown
  clear?: (h: unknown) => void
}

export function criarDigitacao(op: OpcoesDigitacao) {
  const set = op.set ?? ((f, ms) => setTimeout(f, ms))
  const clear = op.clear ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>))
  let repete: unknown
  let para: unknown
  let acordando: unknown
  let ativa = false
  const encerra = () => {
    ativa = false
    clear(repete)
    clear(para)
    clear(acordando)
  }
  const agenda = () => {
    repete = set(() => {
      if (!ativa) return
      op.reage('acompanha-digitacao')
      agenda()
    }, REPETE_DIGITACAO_MS)
  }
  return {
    tecla() {
      if (!ativa) {
        ativa = true
        if (op.acorda?.()) acordando = set(() => op.reage('acompanha-digitacao'), ABRE_OLHOS_MS)
        else op.reage('acompanha-digitacao')
        agenda()
      }
      clear(para)
      para = set(encerra, PARA_DIGITACAO_MS)
    },
    para: encerra,
  }
}
