import type { HousekeepingPanel } from '@broto/tipos'
import { pede } from './api'

export const zeladoria = {
  painel: (ws: string) => pede<HousekeepingPanel>('GET', `/w/${ws}/housekeeping`),
  liga: (ws: string, ligada: boolean) => pede<HousekeepingPanel>('PUT', `/w/${ws}/housekeeping`, { ligada }),
}
