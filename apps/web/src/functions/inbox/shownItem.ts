export const shownItem = <T extends { chave: string }>(order: T[], shown: string | null): T | null =>
  order.find((i) => i.chave === shown) ?? order[0] ?? null
