import type { Mensagem } from '@broto/tipos'
import { type Chave, t } from '@/comum/i18n'

export type ItemDaConversa =
  | { tipo: 'dia'; chave: string; rotulo: string }
  | { tipo: 'mensagem'; chave: string; m: Mensagem; primeira: boolean; ultima: boolean }

const JUNTA_MS = 3 * 60_000

const mesmoDia = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString()

export function rotuloDoDia(ms: number, agora = Date.now()) {
  if (mesmoDia(ms, agora)) return t('day.today')
  if (mesmoDia(ms, agora - 86_400_000)) return t('day.yesterday')
  const d = new Date(ms)
  if (agora - ms < 6 * 86_400_000) return t(`day.${d.getDay()}` as Chave)
  return t('day.full', {
    d: String(d.getDate()).padStart(2, '0'),
    m: String(d.getMonth() + 1).padStart(2, '0'),
    y: d.getFullYear(),
  })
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
