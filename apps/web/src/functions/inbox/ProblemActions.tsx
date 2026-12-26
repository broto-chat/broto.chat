import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { Button } from '../../primitives/base'
import type { GroupedItem } from './inboxGroup'

export function ProblemActions({ item }: { item: GroupedItem }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const { button, details } = item
  if (!button && !details.length) return null
  return (
    <div className="cxa-problema">
      {button && (
        <Button pequeno onClick={() => go(`/w/${ws}/settings/${button.page}`)}>
          {button.label}
        </Button>
      )}
      {details.length > 0 && (
        <details>
          <summary>{t('ui.error.details')}</summary>
          <pre className="cxa-codigo">{details.join('\n\n')}</pre>
        </details>
      )}
    </div>
  )
}
