import type { Call, Result, Turn } from '../history'

const MAX_ARGUMENTS = 500
const MAX_RESULT = 2000

function shorten(text: string, max: number) {
  if (text.length <= max) return text
  const half = Math.floor(max / 2)
  return `${text.slice(0, half)}\n[... cut ...]\n${text.slice(-half)}`
}

function line(c: Call, r: Result | undefined, n: number) {
  const outcome = r?.conteudo ?? 'No result. It may have taken effect: check before repeating.'
  return `${n}. ${c.nome} ${shorten(JSON.stringify(c.argumentos), MAX_ARGUMENTS)}\n${r?.erro ? 'Failed' : 'Result'}: ${shorten(outcome, MAX_RESULT)}`
}

export function actionLines(turns: Turn[]): string {
  const results = new Map<string, Result>()
  for (const t of turns)
    if (t.papel === 'ferramenta') for (const r of t.resultados) results.set(r.chamadaId, r)
  const calls = turns.flatMap((t) => (t.papel === 'assistente' ? t.chamadas : []))
  return calls.map((c, i) => line(c, results.get(c.id), i + 1)).join('\n\n')
}

export function cliRequest(turns: Turn[]): string {
  const last = [...turns].reverse().find((t) => t.papel === 'usuario')
  const request = last && last.papel === 'usuario' ? last.texto : ''
  const done = actionLines(turns)
  if (!done) return request
  return `${request}\n\nYou already started on this request, and the attempt stopped before you could reply. These actions were already taken. Do not repeat them: continue from here.\n\n${done}`
}
