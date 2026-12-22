import {
  completaSecoes,
  confereSensivel,
  corpoModelo,
  MODELOS_CEREBRO,
  type PaginaWiki,
  type RegrasCerebro,
  secoesDe,
  tipoDe,
  tokensDe,
} from '@broto/tipos'
import { useRef, useState } from 'react'
import { api } from '../../../cliente/api'
import { useEstado } from '../../../cliente/store'
import { useT } from '../../../comum/i18n'
import { Botao, Campo, quando } from '../../../primitivas/base'
import { Escolha } from '../../../primitivas/Escolha'
import { Icone } from '../../../primitivas/Icone'
import { Texto } from '../../../primitivas/Texto'
import { type Autor, Aviso, ESCRITA, Ponto, tokens } from './comum'

export function Proposta({
  nota,
  autor,
  age,
}: {
  nota: PaginaWiki
  autor: Autor
  age: (f: () => Promise<unknown>) => Promise<void>
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [ver, setVer] = useState(false)
  const p = nota.proposta
  if (!p) return null
  return (
    <div className="cerebro-proposta">
      <Aviso icone="lapis" papel="atencao">
        <span>
          <b>{autor('agente', p.agenteId)?.nome ?? t('library.review.anAgent')}</b>{' '}
          {t('library.proposal.proposed', { when: quando(p.em) })}
          {p.motivo && <span className="discreto"> “{p.motivo}”</span>}
        </span>
        <Botao pequeno tipo="fantasma" onClick={() => setVer((v) => !v)}>
          {ver ? t('library.proposal.hide') : t('library.proposal.see')}
        </Botao>
        <Botao pequeno tipo="principal" onClick={() => age(() => api.revisaNota(ws, nota.id, 'aceitar'))}>
          {t('library.review.accept')}
        </Botao>
        <Botao pequeno tipo="fantasma" onClick={() => age(() => api.revisaNota(ws, nota.id, 'descartar'))}>
          {t('library.review.discard')}
        </Botao>
      </Aviso>
      {ver && <Diferenca antes={`${nota.resumo}\n\n${nota.corpo}`} depois={`${p.resumo}\n\n${p.corpo}`} />}
    </div>
  )
}

export function Diferenca({ antes, depois }: { antes: string; depois: string }) {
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
  const linhas: { tipo: ' ' | '-' | '+'; texto: string }[] = []
  let i = 0
  let j = 0
  while (i < m || j < n) {
    if (i < m && j < n && a[i] === b[j]) {
      linhas.push({ tipo: ' ', texto: a[i] as string })
      i++
      j++
    } else if (
      j < n &&
      (i >= m || ((t[i] as number[])[j + 1] as number) >= ((t[i + 1] as number[])[j] as number))
    ) {
      linhas.push({ tipo: '+', texto: b[j] as string })
      j++
    } else {
      linhas.push({ tipo: '-', texto: a[i] as string })
      i++
    }
  }
  return (
    <pre className="cerebro-diff">
      {linhas.map((l, k) => (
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
  nota: PaginaWiki | null
  regras: RegrasCerebro
  fecha: (p?: PaginaWiki) => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const inicial = nota ? nota.tipo : (regras.tipos[0]?.id ?? 'nota')
  const [tipoId, setTipoId] = useState(inicial)
  const [titulo, setTitulo] = useState(nota?.titulo ?? '')
  const [resumo, setResumo] = useState(nota?.resumo ?? '')
  const [tags, setTags] = useState(nota?.tags.join(', ') ?? '')
  const [setorId, setSetorId] = useState(nota?.setorId ?? '')
  const [corpo, setCorpo] = useState(nota?.corpo ?? corpoModelo(tipoDe(regras, inicial)))
  const [previa, setPrevia] = useState(false)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const tipo = tipoDe(regras, tipoId)
  const presentes = new Set(secoesDe(corpo).map((s) => s.titulo.toLowerCase()))
  const sensivel = confereSensivel(`${titulo}\n${resumo}\n${corpo}`, regras.nuncaGuardar)

  const trocaTipo = (id: string) => {
    if (!nota && corpo.trim() === corpoModelo(tipo).trim()) setCorpo(corpoModelo(tipoDe(regras, id)))
    setTipoId(id)
  }
  const salva = async () => {
    if (sensivel.length) return
    setErro('')
    setSalvando(true)
    const d = {
      titulo,
      corpo,
      tipo: tipoId,
      resumo: resumo.trim(),
      tags: tags
        .split(',')
        .map((tag) => tag.trim().replace(/^#/, ''))
        .filter(Boolean),
      setorId: setorId || null,
    }
    try {
      fecha(nota ? await api.mudaPagina(ws, nota.id, d) : await api.criaPagina(ws, d))
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setSalvando(false)
    }
  }
  const insere = (s: string) => {
    setCorpo((c) => `${c.replace(/\s*$/, '')}\n\n## ${s}\n\n`)
    requestAnimationFrame(() => {
      const el = area.current
      if (el) {
        el.focus()
        el.selectionStart = el.selectionEnd = el.value.length
      }
    })
  }

  const grupos = Object.entries(MODELOS_CEREBRO)
  const opcoesTipo = [
    ...regras.tipos.map((tp) => ({
      valor: tp.id,
      rotulo: tp.nome,
      sub: tp.descricao,
      grupo: grupos.find(([k]) => k === tp.modelo)?.[1].nome ?? t('library.editor.fromTeam'),
      marca: <Ponto cor={tp.cor} />,
    })),
    ...(regras.tipos.some((tp) => tp.id === 'nota')
      ? []
      : [
          {
            valor: 'nota',
            rotulo: t('library.editor.looseNote'),
            sub: t('library.editor.noType'),
            grupo: t('library.editor.others'),
            marca: <Ponto cor="ouro" />,
          },
        ]),
  ]

  return (
    <form
      className="wiki-editor"
      onSubmit={(e) => {
        e.preventDefault()
        salva()
      }}
    >
      <input
        className="wiki-editor-titulo"
        value={titulo}
        onChange={(e) => setTitulo(e.target.value)}
        placeholder={t('library.editor.noteTitle')}
        aria-label={t('library.editor.titleLabel')}
        required
        maxLength={120}
      />
      <div className="cerebro-campos">
        <Campo rotulo={t('library.editor.type')} dica={t(ESCRITA[tipo.escrita])}>
          <Escolha
            valor={tipoId}
            opcoes={opcoesTipo}
            muda={trocaTipo}
            rotulo={t('library.editor.noteType')}
            cheia
          />
        </Campo>
        <Campo
          rotulo={t('library.editor.whoSees')}
          dica={setorId ? t('library.editor.sectorOnly') : t('library.editor.allAgentsRead')}
        >
          <Escolha
            valor={setorId}
            opcoes={[
              { valor: '', rotulo: t('library.editor.wholeTeam') },
              ...(painel?.setores ?? []).map((s) => ({ valor: s.id, rotulo: s.nome })),
            ]}
            muda={setSetorId}
            rotulo={t('library.editor.sector')}
            cheia
          />
        </Campo>
      </div>
      <Campo
        rotulo={t('library.editor.summary')}
        dica={t('library.editor.summaryHint', { n: resumo.length })}
      >
        <input
          value={resumo}
          onChange={(e) => setResumo(e.target.value)}
          maxLength={160}
          placeholder={t('library.editor.summaryPlaceholder')}
        />
      </Campo>
      <Campo rotulo={t('library.editor.tags')} dica={t('library.editor.tagsHint')}>
        <input
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          placeholder={t('library.editor.tagsPlaceholder')}
        />
      </Campo>

      <div className="abas abas-p">
        <button type="button" className={previa ? '' : 'sel'} onClick={() => setPrevia(false)}>
          {t('library.editor.write')}
        </button>
        <button type="button" className={previa ? 'sel' : ''} onClick={() => setPrevia(true)}>
          {t('library.editor.preview')}
        </button>
      </div>
      <div className="cerebro-escrita">
        {previa ? (
          <div className="wiki-corpo wiki-previa">
            <Texto texto={corpo || t('library.editor.nothingYet')} />
          </div>
        ) : (
          <textarea
            ref={area}
            value={corpo}
            onChange={(e) => setCorpo(e.target.value)}
            rows={18}
            aria-label={t('library.editor.bodyLabel')}
            placeholder={t('library.editor.bodyPlaceholder')}
            onKeyDown={(e) => {
              if (e.key === 's' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault()
                salva()
              }
            }}
          />
        )}
        {tipo.secoes.length > 0 && (
          <aside className="cerebro-modelo">
            <p className="secao-titulo">{t('library.editor.sections', { type: tipo.nome.toUpperCase() })}</p>
            <ul>
              {tipo.secoes.map((s) => {
                const tem = presentes.has(s.titulo.toLowerCase())
                return (
                  <li key={s.titulo} className={tem ? 'feita' : ''}>
                    <button type="button" disabled={tem} onClick={() => insere(s.titulo)}>
                      <Icone nome={tem ? 'ok' : 'mais'} tamanho={12} />
                      {s.titulo}
                    </button>
                    <span>{s.dica}</span>
                  </li>
                )
              })}
            </ul>
            {tipo.secoes.some((s) => !presentes.has(s.titulo.toLowerCase())) && (
              <button
                type="button"
                className="link-botao pequeno"
                onClick={() => setCorpo(completaSecoes(corpo, tipo))}
              >
                {t('library.editor.insertMissing')}
              </button>
            )}
            <p className="discreto pequeno">{t('library.editor.sectionsHint')}</p>
          </aside>
        )}
      </div>
      {sensivel.length > 0 && (
        <p className="erro-texto" role="alert">
          {t('library.editor.sensitive', { list: sensivel.join('; ') })}
        </p>
      )}
      {erro && (
        <p className="erro-texto" role="alert">
          {erro}
        </p>
      )}
      <div className="linha">
        <span className="discreto pequeno">
          {t('library.editor.footer', { tokens: tokens(tokensDe(corpo)) })}
        </span>
        <span className="espaco" />
        <Botao tipo="fantasma" pequeno onClick={() => fecha()}>
          {t('library.editor.cancel')}
        </Botao>
        <Botao
          tipo="principal"
          pequeno
          type="submit"
          disabled={salvando || !titulo.trim() || sensivel.length > 0}
        >
          {nota ? t('library.editor.save') : t('library.editor.saveToBrain')}
        </Botao>
      </div>
    </form>
  )
}
