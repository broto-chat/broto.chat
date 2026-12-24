import type { HousekeepingPanel } from '@broto/types'
import { pede } from './api'

export const housekeeping = {
  painel: (ws: string) => pede<HousekeepingPanel>('GET', `/w/${ws}/housekeeping`),
  liga: (ws: string, enabled: boolean) =>
    pede<HousekeepingPanel>('PUT', `/w/${ws}/housekeeping`, { ligada: enabled }),
}
