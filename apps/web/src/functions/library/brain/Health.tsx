import {
  alwaysRules,
  type BrainHealth,
  type BrainRules,
  LOOSE_TYPE,
  tokensOf,
  typeOf,
  type WikiPage,
} from '@broto/types'
import { useState } from 'react'
import { useT } from '../../../common/i18n'
import { Icon } from '../../../primitives/Icon'
import { CommonReturn, fmt, type Seen, tokens } from './common'

export function indexCost(notes: WikiPage[], rules: BrainRules) {
  const active = notes.filter((n) => n.estado === 'active')
  let text = ''
  for (const t of [...rules.tipos, LOOSE_TYPE]) {
    const ns = active.filter((n) => typeOf(rules, n.tipo).id === t.id)
    if (ns.length)
      text += `${t.nome} (${ns.length}): ${ns
        .slice(0, 6)
        .map((n) => n.slug)
        .join(', ')}\n`
  }
  for (const n of active.filter((x) => x.fixada)) text += `${n.slug}: ${n.resumo}\n`
  for (const n of alwaysRules(notes).entram) text += `${n.titulo}\n${n.corpo}\n`
  return tokensOf(text) + 80
}

export function Health({
  notes,
  health,
  rules,
  onOpen,
}: {
  notes: WikiPage[]
  health: BrainHealth
  rules: BrainRules
  onOpen: (p: WikiPage | Seen | null) => void
}) {
  const { t } = useT()
  const [open, setOpen] = useState<string | null>(null)
  const active = notes.filter((n) => n.estado === 'active')
  const total = active.reduce((s, n) => s + tokensOf(n.corpo), 0)
  const index = indexCost(notes, rules)
  const list = (ids: string[]) => notes.filter((n) => ids.includes(n.id))
  const blocks: { chave: string; titulo: string; dica: string; notas: WikiPage[]; papel: string }[] = [
    {
      chave: 'quebrados',
      titulo: t('library.health.broken.title'),
      dica: t('library.health.broken.hint'),
      notas: list(health.quebrados.map((q) => q.notaId)),
      papel: 'erro',
    },
    {
      chave: 'vencidas',
      titulo: t('library.health.due.title'),
      dica: t('library.health.due.hint'),
      notas: list(health.vencidas),
      papel: 'atencao',
    },
    {
      chave: 'semResumo',
      titulo: t('library.health.noSummary.title'),
      dica: t('library.health.noSummary.hint'),
      notas: list(health.semResumo),
      papel: 'atencao',
    },
    {
      chave: 'vazias',
      titulo: t('library.health.empty.title'),
      dica: t('library.health.empty.hint'),
      notas: list(health.vazias),
      papel: 'neutro',
    },
    {
      chave: 'orfas',
      titulo: t('library.health.orphans.title'),
      dica: t('library.health.orphans.hint'),
      notas: list(health.orfas),
      papel: 'neutro',
    },
  ]
  return (
    <div className="cerebro-vista">
      <CommonReturn onOpen={onOpen} />
      <h2>{t('library.health.title')}</h2>
      <div className="cerebro-custos">
        <div>
          <strong>{fmt.format(active.length)}</strong>
          <span>{t('library.health.activeNotes')}</span>
        </div>
        <div>
          <strong>{tokens(index)}</strong>
          <span>{t('library.health.index')}</span>
        </div>
        <div>
          <strong>{tokens(Math.min(rules.orcamento, 9600) / 4)}</strong>
          <span>{t('library.health.perRead')}</span>
        </div>
        <div>
          <strong>{tokens(total)}</strong>
          <span>{t('library.health.whole')}</span>
        </div>
      </div>
      <ul className="cerebro-saude">
        {blocks.map((b) => (
          <li key={b.chave}>
            <button
              type="button"
              className="cerebro-saude-linha"
              aria-expanded={open === b.chave}
              disabled={b.notas.length === 0}
              onClick={() => setOpen(open === b.chave ? null : b.chave)}
            >
              <span className={`cerebro-saude-n papel-${b.notas.length ? b.papel : 'pronto'}`}>
                {b.notas.length || <Icon name="ok" size={13} />}
              </span>
              <span>
                <b>{b.titulo}</b>
                <span className="discreto pequeno"> · {b.dica}</span>
              </span>
              <span className="espaco" />
              {b.notas.length > 0 && <Icon name={open === b.chave ? 'cima' : 'baixo'} size={12} />}
            </button>
            {open === b.chave && (
              <div className="filtros cerebro-saude-notas">
                {b.notas.map((n) => (
                  <button key={n.id} type="button" className="pilula" onClick={() => onOpen(n)}>
                    {n.titulo}
                    {b.chave === 'quebrados' && (
                      <span className="discreto">
                        {' → '}
                        {health.quebrados
                          .filter((q) => q.notaId === n.id)
                          .map((q) => q.alvo)
                          .join(', ')}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
