import {
  BRAIN_MODELS,
  type BrainRules,
  checkSensitive,
  completeSections,
  modelBody,
  sectionsOf,
  tokensOf,
  typeOf,
  type WikiPage,
} from '@broto/types'
import { useRef, useState } from 'react'
import { api } from '../../../client/api'
import { useAppState } from '../../../client/store'
import { useT } from '../../../common/i18n'
import { TextBlock } from '../../../common/TextBlock'
import { Button, Field, when } from '../../../primitives/base'
import { Choice } from '../../../primitives/Choice'
import { Icon } from '../../../primitives/Icon'
import { type CommonAuthor, Point, tokens, WRITING } from './common'

export function Proposal({
  note,
  author,
  age,
}: {
  note: WikiPage
  author: CommonAuthor
  age: (f: () => Promise<unknown>) => Promise<void>
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const [see, setSee] = useState(false)
  const p = note.proposta
  if (!p) return null
  const who = author('agent', p.agenteId)?.nome ?? t('library.review.anAgent')
  return (
    <section className="leitura-proposta" aria-label={t('library.reading.forReview')}>
      <p>
        <strong>{t('library.reading.forReview')}</strong>
        <span>{t('library.reading.changeWhen', { when: when(p.em) })}</span>
      </p>
      <div>
        <h3>{t('library.reading.proposes', { name: who })}</h3>
        {p.motivo && <p>{p.motivo}</p>}
      </div>
      <div className="leitura-proposta-acoes">
        <button
          type="button"
          className="secoes-botao principal"
          onClick={() => age(() => api.revisaNota(ws, note.id, 'aceitar'))}
        >
          {t('library.review.accept')}
        </button>
        <button type="button" className="secoes-botao" aria-expanded={see} onClick={() => setSee((v) => !v)}>
          {see ? t('library.proposal.hide') : t('library.proposal.see')}
        </button>
        <button
          type="button"
          className="secoes-botao liso"
          onClick={() => age(() => api.revisaNota(ws, note.id, 'descartar'))}
        >
          {t('library.review.discard')}
        </button>
      </div>
      {see && <Difference before={`${note.resumo}\n\n${note.corpo}`} after={`${p.resumo}\n\n${p.corpo}`} />}
    </section>
  )
}

export function Difference({ before, after }: { before: string; after: string }) {
  const a = before.split('\n')
  const b = after.split('\n')
  const m = a.length
  const n = b.length
  const t: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0))
  for (let i = m - 1; i >= 0; i--)
    for (let j = n - 1; j >= 0; j--)
      (t[i] as number[])[j] =
        a[i] === b[j]
          ? ((t[i + 1] as number[])[j + 1] as number) + 1
          : Math.max((t[i + 1] as number[])[j] as number, (t[i] as number[])[j + 1] as number)
  const lines: { tipo: ' ' | '-' | '+'; texto: string }[] = []
  let i = 0
  let j = 0
  while (i < m || j < n) {
    if (i < m && j < n && a[i] === b[j]) {
      lines.push({ tipo: ' ', texto: a[i] as string })
      i++
      j++
    } else if (
      j < n &&
      (i >= m || ((t[i] as number[])[j + 1] as number) >= ((t[i + 1] as number[])[j] as number))
    ) {
      lines.push({ tipo: '+', texto: b[j] as string })
      j++
    } else {
      lines.push({ tipo: '-', texto: a[i] as string })
      i++
    }
  }
  return (
    <pre className="cerebro-diff">
      {lines.map((l, k) => (
        <span key={k} className={l.tipo === '+' ? 'mais' : l.tipo === '-' ? 'menos' : ''}>
          {l.tipo} {l.texto || ' '}
          {'\n'}
        </span>
      ))}
    </pre>
  )
}

export function Editor({
  note,
  rules,
  onClose,
}: {
  note: WikiPage | null
  rules: BrainRules
  onClose: (p?: WikiPage) => void
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const initial = note ? note.tipo : (rules.tipos[0]?.id ?? 'nota')
  const [typeId, setTypeId] = useState(initial)
  const [title, setTitle] = useState(note?.titulo ?? '')
  const [summary, setSummary] = useState(note?.resumo ?? '')
  const [tags, setTags] = useState(note?.tags.join(', ') ?? '')
  const [departmentId, setDepartmentId] = useState(note?.setorId ?? '')
  const [body, setBody] = useState(note?.corpo ?? modelBody(typeOf(rules, initial)))
  const [preview, setPreview] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const type = typeOf(rules, typeId)
  const present = new Set(sectionsOf(body).map((s) => s.titulo.toLowerCase()))
  const sensitive = checkSensitive(`${title}\n${summary}\n${body}`, rules.nuncaGuardar)

  const swapType = (id: string) => {
    if (!note && body.trim() === modelBody(type).trim()) setBody(modelBody(typeOf(rules, id)))
    setTypeId(id)
  }
  const save = async () => {
    if (sensitive.length) return
    setError('')
    setSaving(true)
    const d = {
      titulo: title,
      corpo: body,
      tipo: typeId,
      resumo: summary.trim(),
      tags: tags
        .split(',')
        .map((tag) => tag.trim().replace(/^#/, ''))
        .filter(Boolean),
      setorId: departmentId || null,
    }
    try {
      onClose(note ? await api.mudaPagina(ws, note.id, d) : await api.criaPagina(ws, d))
    } catch (x) {
      setError((x as Error).message)
    } finally {
      setSaving(false)
    }
  }
  const insert = (s: string) => {
    setBody((c) => `${c.replace(/\s*$/, '')}\n\n## ${s}\n\n`)
    requestAnimationFrame(() => {
      const el = area.current
      if (el) {
        el.focus()
        el.selectionStart = el.selectionEnd = el.value.length
      }
    })
  }

  const groups = Object.entries(BRAIN_MODELS)
  const typeOptions = [
    ...rules.tipos.map((tp) => ({
      valor: tp.id,
      rotulo: tp.nome,
      sub: tp.descricao,
      grupo: groups.find(([k]) => k === tp.modelo)?.[1].nome ?? t('library.editor.fromTeam'),
      marca: <Point color={tp.cor} />,
    })),
    ...(rules.tipos.some((tp) => tp.id === 'nota')
      ? []
      : [
          {
            valor: 'nota',
            rotulo: t('library.editor.looseNote'),
            sub: t('library.editor.noType'),
            grupo: t('library.editor.others'),
            marca: <Point color="ouro" />,
          },
        ]),
  ]

  return (
    <form
      className="wiki-editor"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <input
        className="wiki-editor-titulo"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={t('library.editor.noteTitle')}
        aria-label={t('library.editor.titleLabel')}
        required
        maxLength={120}
      />
      <div className="cerebro-campos">
        <Field label={t('library.editor.type')} hint={t(WRITING[type.escrita])}>
          <Choice
            value={typeId}
            options={typeOptions}
            onChange={swapType}
            label={t('library.editor.noteType')}
            full
          />
        </Field>
        <Field
          label={t('library.editor.whoSees')}
          hint={departmentId ? t('library.editor.sectorOnly') : t('library.editor.allAgentsRead')}
        >
          <Choice
            value={departmentId}
            options={[
              { valor: '', rotulo: t('library.editor.wholeTeam') },
              ...(panel?.setores ?? []).map((s) => ({ valor: s.id, rotulo: s.nome })),
            ]}
            onChange={setDepartmentId}
            label={t('library.editor.sector')}
            full
          />
        </Field>
      </div>
      <Field
        label={t('library.editor.summary')}
        hint={t('library.editor.summaryHint', { n: summary.length })}
      >
        <input
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          maxLength={160}
          placeholder={t('library.editor.summaryPlaceholder')}
        />
      </Field>
      <Field label={t('library.editor.tags')} hint={t('library.editor.tagsHint')}>
        <input
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          placeholder={t('library.editor.tagsPlaceholder')}
        />
      </Field>

      <div className="abas abas-p">
        <button type="button" className={preview ? '' : 'sel'} onClick={() => setPreview(false)}>
          {t('library.editor.write')}
        </button>
        <button type="button" className={preview ? 'sel' : ''} onClick={() => setPreview(true)}>
          {t('library.editor.preview')}
        </button>
      </div>
      <div className="cerebro-escrita">
        {preview ? (
          <div className="wiki-corpo wiki-previa">
            <TextBlock text={body || t('library.editor.nothingYet')} />
          </div>
        ) : (
          <textarea
            ref={area}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={18}
            aria-label={t('library.editor.bodyLabel')}
            placeholder={t('library.editor.bodyPlaceholder')}
            onKeyDown={(e) => {
              if (e.key === 's' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault()
                save()
              }
            }}
          />
        )}
        {type.secoes.length > 0 && (
          <aside className="cerebro-modelo">
            <p className="secao-titulo">{t('library.editor.sections', { type: type.nome.toUpperCase() })}</p>
            <ul>
              {type.secoes.map((s) => {
                const has = present.has(s.titulo.toLowerCase())
                return (
                  <li key={s.titulo} className={has ? 'feita' : ''}>
                    <button type="button" disabled={has} onClick={() => insert(s.titulo)}>
                      <Icon name={has ? 'ok' : 'mais'} size={12} />
                      {s.titulo}
                    </button>
                    <span>{s.dica}</span>
                  </li>
                )
              })}
            </ul>
            {type.secoes.some((s) => !present.has(s.titulo.toLowerCase())) && (
              <button
                type="button"
                className="link-botao pequeno"
                onClick={() => setBody(completeSections(body, type))}
              >
                {t('library.editor.insertMissing')}
              </button>
            )}
            <p className="discreto pequeno">{t('library.editor.sectionsHint')}</p>
          </aside>
        )}
      </div>
      {sensitive.length > 0 && (
        <p className="erro-texto" role="alert">
          {t('library.editor.sensitive', { list: sensitive.join('; ') })}
        </p>
      )}
      {error && (
        <p className="erro-texto" role="alert">
          {error}
        </p>
      )}
      <div className="linha">
        <span className="discreto pequeno">
          {t('library.editor.footer', { tokens: tokens(tokensOf(body)) })}
        </span>
        <span className="espaco" />
        <Button tipo="fantasma" pequeno onClick={() => onClose()}>
          {t('library.editor.cancel')}
        </Button>
        <Button
          tipo="principal"
          pequeno
          type="submit"
          disabled={saving || !title.trim() || sensitive.length > 0}
        >
          {note ? t('library.editor.save') : t('library.editor.saveToBrain')}
        </Button>
      </div>
    </form>
  )
}
