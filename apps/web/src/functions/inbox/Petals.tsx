import { useId } from 'react'

const PETALS =
  'M27 25a9 9 0 1 0 18 0a9 9 0 1 0-18 0M36.5 30.5a9 9 0 1 0 18 0a9 9 0 1 0-18 0M36.5 41.5a9 9 0 1 0 18 0a9 9 0 1 0-18 0M27 47a9 9 0 1 0 18 0a9 9 0 1 0-18 0M17.5 41.5a9 9 0 1 0 18 0a9 9 0 1 0-18 0M17.5 30.5a9 9 0 1 0 18 0a9 9 0 1 0-18 0M27 36a9 9 0 1 0 18 0a9 9 0 1 0-18 0'

export function Petals({ passo = 72 }: { passo?: number }) {
  const id = `petalas-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  return (
    <svg className="petalas" aria-hidden="true" width="100%" height="100%">
      <defs>
        <pattern id={id} width={passo} height={passo} patternUnits="userSpaceOnUse">
          <path d={PETALS} transform={`scale(${passo / 72})`} fill="currentColor" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  )
}
