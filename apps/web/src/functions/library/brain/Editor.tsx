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
  nota,
  autor,
  age,
}: {
  nota: WikiPage
  autor: CommonAuthor
  age: (f: () => Promise<unknown>) => Promise<void>
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const [see, setSee] = useState(false)
  const p = nota.proposta
  if (!p) return null
  const who = autor('agent', p.agenteId)?.nome ?? t('library.review.anAgent')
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
          onClick={() => age(() => api.revisaNota(ws, nota.id, 'aceitar'))}
        >
          {t('library.review.accept')}
        </button>
        <button type="button" className="secoes-botao" aria-expanded={see} onClick={() => setSee((v) => !v)}>
          {see ? t('library.proposal.hide') : t('library.proposal.see')}
        </button>
        <button
          type="button"
          className="secoes-botao liso"
          onClick={() => age(() => api.revisaNota(ws, nota.id, 'descartar'))}
        >
          {t('library.review.discard')}
        </button>
      </div>
      {see && <Difference antes={`${nota.resumo}\n\n${nota.corpo}`} depois={`${p.resumo}\n\n${p.corpo}`} />}
    </section>
  )
}

export function Difference({ antes, depois }: { antes: string; depois: string }) {
  const a = antes.split('\n')
  const b = depois.split('\n')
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
  nota,
  regras,
  fecha,
}: {
  nota: WikiPage | null
  regras: BrainRules
  fecha: (p?: WikiPage) => void
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const initial = nota ? nota.tipo : (regras.tipos[0]?.id ?? 'nota')
  const [typeId, setTypeId] = useState(initial)
  const [title, setTitle] = useState(nota?.titulo ?? '')
  const [summary, setSummary] = useState(nota?.resumo ?? '')
  const [tags, setTags] = useState(nota?.tags.join(', ') ?? '')
  const [departmentId, setDepartmentId] = useState(nota?.setorId ?? '')
  const [body, setBody] = useState(nota?.corpo ?? modelBody(typeOf(regras, initial)))
  const [preview, setPreview] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const type = typeOf(regras, typeId)
  const present = new Set(sectionsOf(body).map((s) => s.titulo.toLowerCase()))
  const sensitive = checkSensitive(`${title}\n${summary}\n${body}`, regras.nuncaGuardar)

  const swapType = (id: string) => {
    if (!nota && body.trim() === modelBody(type).trim()) setBody(modelBody(typeOf(regras, id)))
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
      fecha(nota ? await api.mudaPagina(ws, nota.id, d) : await api.criaPagina(ws, d))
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
    ...regras.tipos.map((tp) => ({
      valor: tp.id,
      rotulo: tp.nome,
      sub: tp.descricao,
      grupo: groups.find(([k]) => k === tp.modelo)?.[1].nome ?? t('library.editor.fromTeam'),
      marca: <Point cor={tp.cor} />,
    })),
    ...(regras.tipos.some((tp) => tp.id === 'nota')
      ? []
      : [
          {
            valor: 'nota',
            rotulo: t('library.editor.looseNote'),
            sub: t('library.editor.noType'),
            grupo: t('library.editor.others'),
            marca: <Point cor="ouro" />,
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
        <Field rotulo={t('library.editor.type')} dica={t(WRITING[type.escrita])}>
          <Choice
            valor={typeId}
            opcoes={typeOptions}
            muda={swapType}
            rotulo={t('library.editor.noteType')}
            cheia
          />
        </Field>
        <Field
          rotulo={t('library.editor.whoSees')}
          dica={departmentId ? t('library.editor.sectorOnly') : t('library.editor.allAgentsRead')}
        >
          <Choice
            valor={departmentId}
            opcoes={[
              { valor: '', rotulo: t('library.editor.wholeTeam') },
              ...(panel?.setores ?? []).map((s) => ({ valor: s.id, rotulo: s.nome })),
            ]}
            muda={setDepartmentId}
            rotulo={t('library.editor.sector')}
            cheia
          />
        </Field>
      </div>
      <Field
        rotulo={t('library.editor.summary')}
        dica={t('library.editor.summaryHint', { n: summary.length })}
      >
        <input
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          maxLength={160}
          placeholder={t('library.editor.summaryPlaceholder')}
        />
      </Field>
      <Field rotulo={t('library.editor.tags')} dica={t('library.editor.tagsHint')}>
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
            <TextBlock texto={body || t('library.editor.nothingYet')} />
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
                      <Icon nome={has ? 'ok' : 'mais'} tamanho={12} />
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
        <Button tipo="fantasma" pequeno onClick={() => fecha()}>
          {t('library.editor.cancel')}
        </Button>
        <Button
          tipo="principal"
          pequeno
          type="submit"
          disabled={saving || !title.trim() || sensitive.length > 0}
        >
          {nota ? t('library.editor.save') : t('library.editor.saveToBrain')}
        </Button>
      </div>
    </form>
  )
}
