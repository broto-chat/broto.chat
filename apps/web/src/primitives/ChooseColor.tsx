import { translate } from '@broto/types'
import { DepartmentMark } from './People'

const COLORS = ['violet', 'bleu', 'turquoise', 'vert', 'ouro', 'ambre', 'orange', 'rose']
export function ChooseColor({ color, onChange }: { color: string; onChange: (c: string) => void }) {
  return (
    <div className="escolhe-cor" role="radiogroup" aria-label={translate('ui.color.label')}>
      {COLORS.map((c) => (
        // biome-ignore lint/a11y/useSemanticElements: color dots with radio keyboard
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={color === c}
          aria-label={translate(`ui.color.${c}`)}
          className={`bolinha-cor ${color === c ? 'sel' : ''}`}
          onClick={() => onChange(c)}
        >
          <DepartmentMark department={{ cor: c }} size={18} />
        </button>
      ))}
    </div>
  )
}
