import {
  type PaginaWiki,
  type RegrasCerebro,
  regrasSempre,
  type SaudeCerebro,
  TIPO_SOLTO,
  tipoDe,
  tokensDe,
} from '@broto/tipos'
import { useState } from 'react'
import { useT } from '../../../comum/i18n'
import { Icone } from '../../../primitivas/Icone'
import { fmt, tokens, type Vista, Voltar } from './comum'

export function custoDoIndice(notas: PaginaWiki[], regras: RegrasCerebro) {
  const ativas = notas.filter((n) => n.estado === 'active')
  let texto = ''
  for (const t of [...regras.tipos, TIPO_SOLTO]) {
    const ns = ativas.filter((n) => tipoDe(regras, n.tipo).id === t.id)
    if (ns.length)
      texto += `${t.nome} (${ns.length}): ${ns
        .slice(0, 6)
        .map((n) => n.slug)
        .join(', ')}\n`
  }
  for (const n of ativas.filter((x) => x.fixada)) texto += `${n.slug}: ${n.resumo}\n`
  for (const n of regrasSempre(notas).entram) texto += `${n.titulo}\n${n.corpo}\n`
  return tokensDe(texto) + 80
}

export function Saude({
  notas,
  saude,
  regras,
  abre,
}: {
  notas: PaginaWiki[]
  saude: SaudeCerebro
  regras: RegrasCerebro
  abre: (p: PaginaWiki | Vista | null) => void
}) {
  const { t } = useT()
  const [aberto, setAberto] = useState<string | null>(null)
  const ativas = notas.filter((n) => n.estado === 'active')
  const total = ativas.reduce((s, n) => s + tokensDe(n.corpo), 0)
  const indice = custoDoIndice(notas, regras)
  const lista = (ids: string[]) => notas.filter((n) => ids.includes(n.id))
  const blocos: { chave: string; titulo: string; dica: string; notas: PaginaWiki[]; papel: string }[] = [
    {
      chave: 'quebrados',
      titulo: t('library.health.broken.title'),
      dica: t('library.health.broken.hint'),
      notas: lista(saude.quebrados.map((q) => q.notaId)),
      papel: 'erro',
    },
    {
      chave: 'vencidas',
      titulo: t('library.health.due.title'),
      dica: t('library.health.due.hint'),
      notas: lista(saude.vencidas),
      papel: 'atencao',
    },
    {
      chave: 'semResumo',
      titulo: t('library.health.noSummary.title'),
      dica: t('library.health.noSummary.hint'),
      notas: lista(saude.semResumo),
      papel: 'atencao',
    },
    {
      chave: 'vazias',
      titulo: t('library.health.empty.title'),
      dica: t('library.health.empty.hint'),
      notas: lista(saude.vazias),
      papel: 'neutro',
    },
    {
      chave: 'orfas',
      titulo: t('library.health.orphans.title'),
      dica: t('library.health.orphans.hint'),
      notas: lista(saude.orfas),
      papel: 'neutro',
    },
  ]
  return (
    <div className="cerebro-vista">
      <Voltar abre={abre} />
      <h2>{t('library.health.title')}</h2>
      <div className="cerebro-custos">
        <div>
          <strong>{fmt.format(ativas.length)}</strong>
          <span>{t('library.health.activeNotes')}</span>
        </div>
        <div>
          <strong>{tokens(indice)}</strong>
          <span>{t('library.health.index')}</span>
        </div>
        <div>
          <strong>{tokens(Math.min(regras.orcamento, 9600) / 4)}</strong>
          <span>{t('library.health.perRead')}</span>
        </div>
        <div>
          <strong>{tokens(total)}</strong>
          <span>{t('library.health.whole')}</span>
        </div>
      </div>
      <ul className="cerebro-saude">
        {blocos.map((b) => (
          <li key={b.chave}>
            <button
              type="button"
              className="cerebro-saude-linha"
              aria-expanded={aberto === b.chave}
              disabled={b.notas.length === 0}
              onClick={() => setAberto(aberto === b.chave ? null : b.chave)}
            >
              <span className={`cerebro-saude-n papel-${b.notas.length ? b.papel : 'pronto'}`}>
                {b.notas.length || <Icone nome="ok" tamanho={13} />}
              </span>
              <span>
                <b>{b.titulo}</b>
                <span className="discreto pequeno"> · {b.dica}</span>
              </span>
              <span className="espaco" />
              {b.notas.length > 0 && <Icone nome={aberto === b.chave ? 'cima' : 'baixo'} tamanho={12} />}
            </button>
            {aberto === b.chave && (
              <div className="filtros cerebro-saude-notas">
                {b.notas.map((n) => (
                  <button key={n.id} type="button" className="pilula" onClick={() => abre(n)}>
                    {n.titulo}
                    {b.chave === 'quebrados' && (
                      <span className="discreto">
                        {' → '}
                        {saude.quebrados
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
