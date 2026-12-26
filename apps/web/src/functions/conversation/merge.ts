import type { Message as Msg } from '@broto/types'

export const merge = (m: Msg, ant: Msg | undefined) =>
  Boolean(
    ant &&
      ant.autorId === m.autorId &&
      ant.autorTipo === m.autorTipo &&
      m.criadoEm - ant.criadoEm < 120_000 &&
      !m.partes.some((p) => p.tipo === 'steps'),
  )
