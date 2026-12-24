import { translate } from '@broto/types'
import { DepartmentMark } from './People'

const COLORS = ['violet', 'bleu', 'turquoise', 'vert', 'ouro', 'ambre', 'orange', 'rose']
export function ChooseColor({ cor, muda }: { cor: string; muda: (c: string) => void }) {
  return (
    <div className="escolhe-cor" role="radiogroup" aria-label={translate('ui.color.label')}>
      {COLORS.map((c) => (
        // biome-ignore lint/a11y/useSemanticElements: color dots with radio keyboard
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={cor === c}
          aria-label={translate(`ui.color.${c}`)}
          className={`bolinha-cor ${cor === c ? 'sel' : ''}`}
          onClick={() => muda(c)}
        >
          <DepartmentMark setor={{ cor: c }} tamanho={18} />
        </button>
      ))}
    </div>
  )
}
