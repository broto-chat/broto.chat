import type { ReactNode } from 'react'
import { Failure, Skeleton } from './States'

export interface Loading<T> {
  data?: T
  failed: boolean
  retry: () => void
}

export function Loaded<T>({
  work,
  level = 'h3',
  loading = <Skeleton />,
  children,
}: {
  work: Loading<T>
  level?: 'h2' | 'h3' | 'h4'
  loading?: ReactNode
  children: (data: T) => ReactNode
}) {
  if (work.data !== undefined) return children(work.data)
  return work.failed ? <Failure nivel={level} aoTentar={work.retry} /> : loading
}
