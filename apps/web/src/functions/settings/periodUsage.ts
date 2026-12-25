export const ofPeriod = <T extends { days: number }>(loaded: T | null, days: number): T | null =>
  loaded?.days === days ? loaded : null
