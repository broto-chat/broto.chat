import { traduz } from '@broto/tipos'
import { MarcaSetor } from './Gente'

const CORES = ['violet', 'bleu', 'turquoise', 'vert', 'ouro', 'ambre', 'orange', 'rose']
export function EscolheCor({ cor, muda }: { cor: string; muda: (c: string) => void }) {
  return (
    <div className="escolhe-cor" role="radiogroup" aria-label={traduz('ui.color.label')}>
      {CORES.map((c) => (
        // biome-ignore lint/a11y/useSemanticElements: bolinhas de cor com teclado de rádio
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={cor === c}
          aria-label={traduz(`ui.color.${c}`)}
          className={`bolinha-cor ${cor === c ? 'sel' : ''}`}
          onClick={() => muda(c)}
        >
          <MarcaSetor setor={{ cor: c }} tamanho={18} />
        </button>
      ))}
    </div>
  )
}
