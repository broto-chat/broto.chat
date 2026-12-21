import { MODELOS_CEREBRO, type PaginaWiki, type RegrasCerebro, type TipoNota } from '@broto/tipos'
import { useRef, useState } from 'react'
import { api } from '../../../cliente/api'
import { pode, recarrega, useEstado } from '../../../cliente/store'
import { useT } from '../../../comum/i18n'
import { baixa } from '../../../primitivas/baixar'
import { Botao, Etiqueta, Interruptor, Segmentado } from '../../../primitivas/base'
import { Escolha } from '../../../primitivas/Escolha'
import { Icone } from '../../../primitivas/Icone'
import { zipa } from '../zip'
import { Ponto, type Vista, Voltar } from './comum'

const DIAS_DE_PRAZO = ['30', '90', '120', '180']

export function Regras({
  regras,
  notas,
  abre,
}: {
  regras: RegrasCerebro
  notas: PaginaWiki[]
  abre: (p: PaginaWiki | Vista | null) => void
}) {
  const { t } = useT()
  const prazos = [
    { valor: 'nunca', rotulo: t('library.rules.due.never') },
    ...DIAS_DE_PRAZO.map((n) => ({ valor: n, rotulo: t('library.rules.due.every', { n }) })),
    { valor: '365', rotulo: t('library.rules.due.yearly') },
  ]
  const ws = useEstado((e) => e.ws) as string
  const podeMudar = pode('workspace.ajustes')
  const podeImportar = pode('wiki.editar')
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [proibidas, setProibidas] = useState(regras.nuncaGuardar.join('\n'))
  const [novo, setNovo] = useState('')
  const arquivos = useRef<HTMLInputElement>(null)
  const pasta = useRef<HTMLInputElement>(null)

  const salva = async (d: Partial<RegrasCerebro>) => {
    setErro('')
    try {
      await api.ajusta(ws, { ajustes: { cerebro: { ...regras, ...d } } })
      await recarrega()
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const mudaTipo = (id: string, d: Partial<TipoNota>) =>
    salva({ tipos: regras.tipos.map((tp) => (tp.id === id ? { ...tp, ...d } : tp)) })
  const aplica = (modelo: string) => {
    const m = MODELOS_CEREBRO[modelo]
    if (!m) return
    const novos = m.tipos.filter((tp) => !regras.tipos.some((x) => x.id === tp.id))
    salva({ tipos: [...regras.tipos, ...novos], modelos: [...new Set([...regras.modelos, modelo])] })
  }
  const criaTipo = () => {
    const nome = novo.trim()
    const id = nome
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
    if (!id || regras.tipos.some((tp) => tp.id === id)) return setErro(t('library.rules.exists'))
    setNovo('')
    salva({
      tipos: [
        ...regras.tipos,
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
  const exporta = async () => {
    setErro('')
    try {
      const { regras: r, arquivos: fs } = await api.exportaCerebro(ws)
      const blob = zipa([...fs, { caminho: 'regras-do-cerebro.json', conteudo: JSON.stringify(r, null, 2) }])
      await baixa(`cerebro-${ws}.zip`, blob)
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const importa = async (lista: FileList | null) => {
    if (!lista?.length) return
    setErro('')
    setAviso('')
    try {
      const fs = await Promise.all(
        [...lista]
          .filter((f) => /\.md$/i.test(f.name) && f.size < 512_000)
          .slice(0, 500)
          .map(async (f) => ({ caminho: f.webkitRelativePath || f.name, conteudo: await f.text() })),
      )
      const r = await api.importaCerebro(ws, fs)
      setAviso(
        r.recusadas.length
          ? t('library.rules.importedLeftOut', {
              created: r.criadas,
              updated: r.atualizadas,
              list: r.recusadas.map((x) => x.caminho).join(', '),
            })
          : t('library.rules.imported', { created: r.criadas, updated: r.atualizadas }),
      )
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const usados = (id: string) => notas.filter((n) => n.tipo === id).length

  return (
    <div className="cerebro-vista cerebro-regras">
      <Voltar abre={abre} />
      <h2>{t('library.brain.rules')}</h2>
      <p className="discreto">{t('library.rules.hint')}</p>
      {!podeMudar && <p className="discreto pequeno">{t('library.rules.adminOnly')}</p>}
      {erro && (
        <p className="erro-texto" role="alert">
          {erro}
        </p>
      )}

      <h3>{t('library.rules.templates')}</h3>
      <div className="cerebro-modelos">
        {Object.entries(MODELOS_CEREBRO).map(([k, m]) => {
          const ja = regras.modelos.includes(k)
          return (
            <div key={k} className={`cerebro-modelo-cartao ${ja ? 'ja' : ''}`}>
              <div className="linha">
                <b>{m.nome}</b>
                <span className="espaco" />
                {ja ? (
                  <Etiqueta papel="pronto" icone="ok">
                    {t('library.rules.applied')}
                  </Etiqueta>
                ) : (
                  <Botao pequeno tipo="secundario" disabled={!podeMudar} onClick={() => aplica(k)}>
                    {t('library.rules.apply')}
                  </Botao>
                )}
              </div>
              <p className="discreto pequeno">{m.descricao}</p>
              <div className="filtros">
                {m.tipos.map((tp) => (
                  <span key={tp.id} className="pilula pequena">
                    <Ponto cor={tp.cor} /> {tp.nome}
                  </span>
                ))}
              </div>
            </div>
          )
        })}
      </div>

      <h3>{t('library.rules.types')}</h3>
      <ul className="cerebro-tipos">
        {regras.tipos.map((tp) => (
          <li key={tp.id}>
            <div className="cerebro-tipo-nome">
              <Ponto cor={tp.cor} />
              <span>
                <b>{tp.nome}</b>
                <span className="discreto pequeno">
                  {' '}
                  ·{' '}
                  {usados(tp.id) === 1
                    ? t('library.rules.notes.one', { n: usados(tp.id) })
                    : t('library.rules.notes.other', { n: usados(tp.id) })}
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
              <Segmentado
                rotulo={t('library.rules.whoWrites', { name: tp.nome })}
                valor={tp.escrita}
                muda={(v) => podeMudar && mudaTipo(tp.id, { escrita: v })}
                opcoes={[
                  { valor: 'livre', texto: t('library.rules.agentWrites') },
                  { valor: 'revisao', texto: t('library.rules.agentProposes') },
                  { valor: 'pessoas', texto: t('library.rules.onlyPeople') },
                ]}
              />
              <Escolha
                valor={tp.revisarDias === null ? 'nunca' : String(tp.revisarDias)}
                opcoes={prazos}
                muda={(v) => mudaTipo(tp.id, { revisarDias: v === 'nunca' ? null : Number(v) })}
                rotulo={t('library.rules.reviewOf', { name: tp.nome })}
                tamanho="p"
                desativado={!podeMudar}
              />
              <button
                type="button"
                className="botao-icone"
                aria-label={t('library.rules.removeType', { name: tp.nome })}
                title={
                  usados(tp.id) ? t('library.rules.removeTypeNotes') : t('library.rules.removeTypeTitle')
                }
                disabled={!podeMudar}
                onClick={() => salva({ tipos: regras.tipos.filter((x) => x.id !== tp.id) })}
              >
                <Icone nome="x" tamanho={14} />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {podeMudar && (
        <form
          className="linha cerebro-novo-tipo"
          onSubmit={(e) => {
            e.preventDefault()
            criaTipo()
          }}
        >
          <input
            value={novo}
            onChange={(e) => setNovo(e.target.value)}
            placeholder={t('library.rules.newType')}
            maxLength={40}
          />
          <Botao pequeno tipo="secundario" type="submit" disabled={!novo.trim()}>
            {t('library.rules.createType')}
          </Botao>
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
            rotulo={t('library.rules.searchFirst')}
            ligado={regras.lerAntes}
            muda={(v) => podeMudar && salva({ lerAntes: v })}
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
            rotulo={t('library.rules.recordAfter')}
            ligado={regras.escreverDepois}
            muda={(v) => podeMudar && salva({ escreverDepois: v })}
          />
        </div>
        <div className="linha">
          <span>
            <b>{t('library.rules.readSize')}</b>
            <br />
            <span className="discreto pequeno">{t('library.rules.readSizeHint')}</span>
          </span>
          <span className="espaco" />
          <Segmentado
            rotulo={t('library.rules.readSizeLabel')}
            valor={String(regras.orcamento)}
            muda={(v) => podeMudar && salva({ orcamento: Number(v) })}
            opcoes={[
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
        value={proibidas}
        disabled={!podeMudar}
        onChange={(e) => setProibidas(e.target.value)}
        onBlur={() => {
          const lista = [
            ...new Set(
              proibidas
                .split('\n')
                .map((x) => x.trim())
                .filter(Boolean),
            ),
          ].slice(0, 100)
          if (lista.join('\n') !== regras.nuncaGuardar.join('\n')) salva({ nuncaGuardar: lista })
        }}
        placeholder={t('library.rules.neverPlaceholder')}
        aria-label={t('library.rules.neverLabel')}
      />

      <h3>{t('library.rules.transfer')}</h3>
      <p className="discreto pequeno">{t('library.rules.transferHint')}</p>
      <div className="linha">
        <Botao pequeno tipo="secundario" icone="download" onClick={exporta}>
          {t('library.rules.export')}
        </Botao>
        <Botao pequeno tipo="secundario" disabled={!podeImportar} onClick={() => arquivos.current?.click()}>
          {t('library.rules.importFiles')}
        </Botao>
        <Botao
          pequeno
          tipo="fantasma"
          icone="pasta"
          disabled={!podeImportar}
          onClick={() => pasta.current?.click()}
        >
          {t('library.rules.importFolder')}
        </Botao>
        <input
          ref={arquivos}
          type="file"
          accept=".md,text/markdown"
          multiple
          hidden
          onChange={(e) => importa(e.target.files)}
        />
        <input
          ref={pasta}
          type="file"
          multiple
          hidden
          {...{ webkitdirectory: '' }}
          onChange={(e) => importa(e.target.files)}
        />
      </div>
      {aviso && <p className="discreto pequeno">{aviso}</p>}
    </div>
  )
}
