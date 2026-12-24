export function setaParaFocar(posicao: number, total: number, passo: -1 | 1): -1 | 1 {
  if (passo === -1) return posicao === 0 ? 1 : -1
  return posicao === total - 1 ? -1 : 1
}
