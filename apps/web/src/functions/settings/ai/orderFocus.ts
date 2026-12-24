export function arrowForFocar(position: number, total: number, step: -1 | 1): -1 | 1 {
  if (step === -1) return position === 0 ? 1 : -1
  return position === total - 1 ? -1 : 1
}
