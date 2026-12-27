import { BRAIN_MODELS, type BrainRules, type NoteType, type WikiPage } from '@broto/types'
import { useRef, useState } from 'react'
import { api } from '../../../client/api'
import { can, reload, useAppState } from '../../../client/store'
import { useT } from '../../../common/i18n'
import { Button, Interruptor, Label, Segmented } from '../../../primitives/base'
import { Choice } from '../../../primitives/Choice'
import { download } from '../../../primitives/download'
import { Icon } from '../../../primitives/Icon'
import { zipa } from '../zip'
import { CommonReturn, Point, type Seen } from './common'

const DEADLINE_DAYS = ['30', '90', '120', '180']

export function Regras({
  rules,
  notes,
  onOpen,
}: {
  rules: BrainRules
  notes: WikiPage[]
  onOpen: (p: WikiPage | Seen | null) => void
}) {
  const { t } = useT()
  const deadlines = [
    { valor: 'nunca', rotulo: t('library.rules.due.never') },
    ...DEADLINE_DAYS.map((n) => ({ valor: n, rotulo: t('library.rules.due.every', { n }) })),
    { valor: '365', rotulo: t('library.rules.due.yearly') },
  ]
  const ws = useAppState((e) => e.ws) as string
  const canChange = can('workspace.ajustes')
  const canImport = can('wiki.editar')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [forbidden, setForbidden] = useState(rules.nuncaGuardar.join('\n'))
  const [fresh, setNew] = useState('')
  const files = useRef<HTMLInputElement>(null)
  const folder = useRef<HTMLInputElement>(null)

  const save = async (d: Partial<BrainRules>) => {
    setError('')
    try {
      await api.ajusta(ws, { ajustes: { cerebro: { ...rules, ...d } } })
      await reload()
    } catch (x) {
      setError((x as Error).message)
    }
  }
  const changeType = (id: string, d: Partial<NoteType>) =>
    save({ tipos: rules.tipos.map((tp) => (tp.id === id ? { ...tp, ...d } : tp)) })
  const apply = (model: string) => {
    const m = BRAIN_MODELS[model]
    if (!m) return
    const novos = m.tipos.filter((tp) => !rules.tipos.some((x) => x.id === tp.id))
    save({ tipos: [...rules.tipos, ...novos], modelos: [...new Set([...rules.modelos, model])] })
  }
  const createType = () => {
    const nome = fresh.trim()
    const id = nome
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
    if (!id || rules.tipos.some((tp) => tp.id === id)) return setError(t('library.rules.exists'))
    setNew('')
    save({
      tipos: [
        ...rules.tipos,
        {
          id,
          nome,
          descricao: 'Tipo do time',
          icone: 'wiki',
          cor: 'rose',
          secoes: [],
          escrita: 'revisao',
          revisarDias: null,
          modelo: 'proprio',
        },
      ],
    })
  }
  const exporting = async () => {
    setError('')
    try {
      const { regras: r, arquivos: fs } = await api.exportaCerebro(ws)
      const blob = zipa([...fs, { caminho: 'regras-do-cerebro.json', conteudo: JSON.stringify(r, null, 2) }])
      await download(`cerebro-${ws}.zip`, blob)
    } catch (x) {
      setError((x as Error).message)
    }
  }
  const importing = async (list: FileList | null) => {
    if (!list?.length) return
    setError('')
    setNotice('')
    try {
      const fs = await Promise.all(
        [...list]
          .filter((f) => /\.md$/i.test(f.name) && f.size < 512_000)
          .slice(0, 500)
          .map(async (f) => ({ caminho: f.webkitRelativePath || f.name, conteudo: await f.text() })),
      )
      const r = await api.importaCerebro(ws, fs)
      setNotice(
        r.recusadas.length
          ? t('library.rules.importedLeftOut', {
              created: r.criadas,
              updated: r.atualizadas,
              list: r.recusadas.map((x) => x.caminho).join(', '),
            })
          : t('library.rules.imported', { created: r.criadas, updated: r.atualizadas }),
      )
    } catch (x) {
      setError((x as Error).message)
    }
  }
  const used = (id: string) => notes.filter((n) => n.tipo === id).length

  return (
    <div className="cerebro-vista cerebro-regras">
      <CommonReturn onOpen={onOpen} />
      <h2>{t('library.brain.rules')}</h2>
      <p className="discreto">{t('library.rules.hint')}</p>
      {!canChange && <p className="discreto pequeno">{t('library.rules.adminOnly')}</p>}
      {error && (
        <p className="erro-texto" role="alert">
          {error}
        </p>
      )}

      <h3>{t('library.rules.templates')}</h3>
      <div className="cerebro-modelos">
        {Object.entries(BRAIN_MODELS).map(([k, m]) => {
          const already = rules.modelos.includes(k)
          return (
            <div key={k} className={`cerebro-modelo-cartao ${already ? 'ja' : ''}`}>
              <div className="linha">
                <b>{m.nome}</b>
                <span className="espaco" />
                {already ? (
                  <Label kind="pronto" icon="ok">
                    {t('library.rules.applied')}
                  </Label>
                ) : (
                  <Button pequeno tipo="secundario" disabled={!canChange} onClick={() => apply(k)}>
                    {t('library.rules.apply')}
                  </Button>
                )}
              </div>
              <p className="discreto pequeno">{m.descricao}</p>
              <div className="filtros">
                {m.tipos.map((tp) => (
                  <span key={tp.id} className="pilula pequena">
                    <Point color={tp.cor} /> {tp.nome}
                  </span>
                ))}
              </div>
            </div>
          )
        })}
      </div>

      <h3>{t('library.rules.types')}</h3>
      <ul className="cerebro-tipos">
        {rules.tipos.map((tp) => (
          <li key={tp.id}>
            <div className="cerebro-tipo-nome">
              <Point color={tp.cor} />
              <span>
                <b>{tp.nome}</b>
                <span className="discreto pequeno">
                  {' '}
                  ·{' '}
                  {used(tp.id) === 1
                    ? t('library.rules.notes.one', { n: used(tp.id) })
                    : t('library.rules.notes.other', { n: used(tp.id) })}
                  {tp.secoes.length > 0 &&
                    ` · ${
                      tp.secoes.length === 1
                        ? t('library.rules.sections.one', { n: tp.secoes.length })
                        : t('library.rules.sections.other', { n: tp.secoes.length })
                    }`}
                </span>
                <br />
                <span className="discreto pequeno">{tp.descricao}</span>
              </span>
            </div>
            <div className="cerebro-tipo-controles">
              <Segmented
                label={t('library.rules.whoWrites', { name: tp.nome })}
                value={tp.escrita}
                onChange={(v) => canChange && changeType(tp.id, { escrita: v })}
                options={[
                  { valor: 'livre', texto: t('library.rules.agentWrites') },
                  { valor: 'revisao', texto: t('library.rules.agentProposes') },
                  { valor: 'pessoas', texto: t('library.rules.onlyPeople') },
                ]}
              />
              <Choice
                value={tp.revisarDias === null ? 'nunca' : String(tp.revisarDias)}
                options={deadlines}
                onChange={(v) => changeType(tp.id, { revisarDias: v === 'nunca' ? null : Number(v) })}
                label={t('library.rules.reviewOf', { name: tp.nome })}
                size="p"
                disabled={!canChange}
              />
              <button
                type="button"
                className="botao-icone"
                aria-label={t('library.rules.removeType', { name: tp.nome })}
                title={used(tp.id) ? t('library.rules.removeTypeNotes') : t('library.rules.removeTypeTitle')}
                disabled={!canChange}
                onClick={() => save({ tipos: rules.tipos.filter((x) => x.id !== tp.id) })}
              >
                <Icon name="x" size={14} />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {canChange && (
        <form
          className="linha cerebro-novo-tipo"
          onSubmit={(e) => {
            e.preventDefault()
            createType()
          }}
        >
          <input
            value={fresh}
            onChange={(e) => setNew(e.target.value)}
            placeholder={t('library.rules.newType')}
            maxLength={40}
          />
          <Button pequeno tipo="secundario" type="submit" disabled={!fresh.trim()}>
            {t('library.rules.createType')}
          </Button>
        </form>
      )}

      <h3>{t('library.rules.agents')}</h3>
      <div className="cerebro-interruptores">
        <div className="linha">
          <span>
            <b>{t('library.rules.searchFirst')}</b>
            <br />
            <span className="discreto pequeno">{t('library.rules.searchFirstHint')}</span>
          </span>
          <span className="espaco" />
          <Interruptor
            label={t('library.rules.searchFirst')}
            enabled={rules.lerAntes}
            onChange={(v) => canChange && save({ lerAntes: v })}
          />
        </div>
        <div className="linha">
          <span>
            <b>{t('library.rules.recordAfter')}</b>
            <br />
            <span className="discreto pequeno">{t('library.rules.recordAfterHint')}</span>
          </span>
          <span className="espaco" />
          <Interruptor
            label={t('library.rules.recordAfter')}
            enabled={rules.escreverDepois}
            onChange={(v) => canChange && save({ escreverDepois: v })}
          />
        </div>
        <div className="linha">
          <span>
            <b>{t('library.rules.readSize')}</b>
            <br />
            <span className="discreto pequeno">{t('library.rules.readSizeHint')}</span>
          </span>
          <span className="espaco" />
          <Segmented
            label={t('library.rules.readSizeLabel')}
            value={String(rules.orcamento)}
            onChange={(v) => canChange && save({ orcamento: Number(v) })}
            options={[
              { valor: '2000', texto: t('library.rules.read.small') },
              { valor: '6000', texto: t('library.rules.read.medium') },
              { valor: '12000', texto: t('library.rules.read.large') },
            ]}
          />
        </div>
      </div>

      <h3>{t('library.rules.never')}</h3>
      <p className="discreto pequeno">{t('library.rules.neverHint')}</p>
      <textarea
        className="cerebro-proibidas"
        rows={4}
        value={forbidden}
        disabled={!canChange}
        onChange={(e) => setForbidden(e.target.value)}
        onBlur={() => {
          const list = [
            ...new Set(
              forbidden
                .split('\n')
                .map((x) => x.trim())
                .filter(Boolean),
            ),
          ].slice(0, 100)
          if (list.join('\n') !== rules.nuncaGuardar.join('\n')) save({ nuncaGuardar: list })
        }}
        placeholder={t('library.rules.neverPlaceholder')}
        aria-label={t('library.rules.neverLabel')}
      />

      <h3>{t('library.rules.transfer')}</h3>
      <p className="discreto pequeno">{t('library.rules.transferHint')}</p>
      <div className="linha">
        <Button pequeno tipo="secundario" icone="download" onClick={exporting}>
          {t('library.rules.export')}
        </Button>
        <Button pequeno tipo="secundario" disabled={!canImport} onClick={() => files.current?.click()}>
          {t('library.rules.importFiles')}
        </Button>
        <Button
          pequeno
          tipo="fantasma"
          icone="pasta"
          disabled={!canImport}
          onClick={() => folder.current?.click()}
        >
          {t('library.rules.importFolder')}
        </Button>
        <input
          ref={files}
          type="file"
          accept=".md,text/markdown"
          multiple
          hidden
          onChange={(e) => importing(e.target.files)}
        />
        <input
          ref={folder}
          type="file"
          multiple
          hidden
          {...{ webkitdirectory: '' }}
          onChange={(e) => importing(e.target.files)}
        />
      </div>
      {notice && <p className="discreto pequeno">{notice}</p>}
    </div>
  )
}
