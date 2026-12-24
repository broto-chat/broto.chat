export interface Undone {
  de: string
  para: string
  em: number
  avisada: boolean
}

export const shouldNotify = (d?: Undone | null): d is Undone => !!d && !d.avisada

export function rollbackReport(d: Undone, platform: string) {
  return {
    tipo: 'atualizacao-desfeita',
    mensagem: `version ${d.de} undone, went back to ${d.para}`,
    onde: platform,
  }
}
