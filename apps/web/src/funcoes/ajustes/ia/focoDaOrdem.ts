/** A seta que recebe o foco depois de mover: a mesma, ou a outra quando a conta chegou na ponta. */
export function setaParaFocar(posicao: number, total: number, passo: -1 | 1): -1 | 1 {
  if (passo === -1) return posicao === 0 ? 1 : -1
  return posicao === total - 1 ? -1 : 1
}
