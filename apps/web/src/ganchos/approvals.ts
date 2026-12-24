import { useSync } from './internal'

export function useRememberPending(approvals: readonly { id: string }[], remember: (id: string) => void) {
  useSync(() => {
    for (const approval of approvals) remember(approval.id)
  }, [approvals])
}
