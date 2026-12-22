import type { Execucao } from '@broto/tipos'

export const AGORA_A_VISTA = 3

export function agoraAVista(ativas: Execucao[], tudo: boolean, max = AGORA_A_VISTA) {
  const ordem = [...ativas].sort(
    (a, b) => Number(a.estado === 'queued') - Number(b.estado === 'queued') || a.criadoEm - b.criadoEm,
  )
  const lista = tudo ? ordem : ordem.slice(0, max)
  return {
    lista,
    escondidas: ordem.length - lista.length,
    naFila: ordem.filter((e) => e.estado === 'queued').length,
  }
}
