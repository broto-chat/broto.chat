import { translate } from '@broto/tipos'
import { MarcaSetor } from './Gente'

const CORES = ['violet', 'bleu', 'turquoise', 'vert', 'ouro', 'ambre', 'orange', 'rose']
export function EscolheCor({ cor, muda }: { cor: string; muda: (c: string) => void }) {
  return (
    <div className="escolhe-cor" role="radiogroup" aria-label={translate('ui.color.label')}>
      {CORES.map((c) => (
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
          <MarcaSetor setor={{ cor: c }} tamanho={18} />
        </button>
      ))}
    </div>
  )
}
