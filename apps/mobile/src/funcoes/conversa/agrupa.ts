import type { Mensagem } from '@broto/tipos'

export type ItemDaConversa =
  | { tipo: 'dia'; chave: string; rotulo: string }
  | { tipo: 'mensagem'; chave: string; m: Mensagem; primeira: boolean; ultima: boolean }

const JUNTA_MS = 3 * 60_000

const mesmoDia = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString()

export function rotuloDoDia(t: number, agora = Date.now()) {
  if (mesmoDia(t, agora)) return 'Hoje'
  if (mesmoDia(t, agora - 86_400_000)) return 'Ontem'
  const d = new Date(t)
  const dias = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
  if (agora - t < 6 * 86_400_000) return dias[d.getDay()] ?? ''
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
}

export function agrupa(ms: Mensagem[], agora = Date.now()): ItemDaConversa[] {
  const itens: ItemDaConversa[] = []
  ms.forEach((m, i) => {
    const antes = ms[i - 1]
    const depois = ms[i + 1]
    if (!antes || !mesmoDia(antes.criadoEm, m.criadoEm))
      itens.push({ tipo: 'dia', chave: `dia-${m.id}`, rotulo: rotuloDoDia(m.criadoEm, agora) })
    const junto = (a: Mensagem | undefined, b: Mensagem | undefined) =>
      !!a &&
      !!b &&
      a.autorTipo === b.autorTipo &&
      a.autorId === b.autorId &&
      a.autorTipo !== 'sistema' &&
      Math.abs(b.criadoEm - a.criadoEm) < JUNTA_MS &&
      mesmoDia(a.criadoEm, b.criadoEm)
    itens.push({ tipo: 'mensagem', chave: m.id, m, primeira: !junto(antes, m), ultima: !junto(m, depois) })
  })
  return itens
}
