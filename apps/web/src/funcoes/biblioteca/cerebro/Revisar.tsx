import { type PaginaWiki, type RegrasCerebro, type SaudeCerebro, tipoDe } from '@broto/tipos'
import { useState } from 'react'
import { api } from '../../../cliente/api'
import { useEstado } from '../../../cliente/store'
import { useT } from '../../../comum/i18n'
import { Broto } from '../../../primitivas/Broto'
import { Botao, Etiqueta, quando } from '../../../primitivas/base'
import { type Autor, ChipTipo, type Vista, Voltar } from './comum'
import { Diferenca } from './Editor'

export function Revisar({
  notas,
  saude,
  regras,
  autor,
  abre,
  edita,
}: {
  notas: PaginaWiki[]
  saude: SaudeCerebro
  regras: RegrasCerebro
  autor: Autor
  abre: (p: PaginaWiki | Vista | null) => void
  edita: (p: PaginaWiki) => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [erro, setErro] = useState('')
  const itens = notas.filter((n) => saude.sugeridas.includes(n.id) || saude.propostas.includes(n.id))
  const age = async (f: () => Promise<unknown>) => {
    setErro('')
    try {
      await f()
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  return (
    <div className="cerebro-vista">
      <Voltar abre={abre} />
      <h2>{t('library.brain.toReview')}</h2>
      <p className="discreto">{t('library.review.hint')}</p>
      {erro && (
        <p className="erro-texto" role="alert">
          {erro}
        </p>
      )}
      {itens.length === 0 ? (
        <div className="cerebro-vazio">
          <Broto cor="vert" expressao="content" tamanho={64} />
          <p className="discreto">{t('library.review.nothing')}</p>
        </div>
      ) : (
        <ul className="cerebro-cartoes">
          {itens.map((n) => {
            const tp = tipoDe(regras, n.tipo)
            const sugerida = n.estado === 'suggested'
            const quem = sugerida
              ? autor(n.autorTipo, n.autorId)
              : autor('agente', n.proposta?.agenteId ?? null)
            return (
              <li key={n.id} className="cerebro-cartao">
                <div className="linha">
                  <ChipTipo tipo={tp} />
                  <Etiqueta papel={sugerida ? 'ia' : 'atencao'}>
                    {sugerida ? t('library.review.newNote') : t('library.brain.change')}
                  </Etiqueta>
                  <span className="espaco" />
                  <span className="discreto pequeno">
                    {quem?.nome ?? t('library.review.anAgent')} ·{' '}
                    {quando(sugerida ? n.criadoEm : (n.proposta?.em ?? n.criadoEm))}
                  </span>
                </div>
                <button type="button" className="cerebro-cartao-titulo" onClick={() => abre(n)}>
                  {sugerida ? n.titulo : (n.proposta?.titulo ?? n.titulo)}
                </button>
                <p className="discreto">{sugerida ? n.resumo : n.proposta?.motivo || n.proposta?.resumo}</p>
                {!sugerida && n.proposta && (
                  <Diferenca
                    antes={`${n.resumo}\n\n${n.corpo}`}
                    depois={`${n.proposta.resumo}\n\n${n.proposta.corpo}`}
                  />
                )}
                <div className="linha">
                  <Botao
                    pequeno
                    tipo="principal"
                    onClick={() => age(() => api.revisaNota(ws, n.id, 'aceitar'))}
                  >
                    {t('library.review.accept')}
                  </Botao>
                  {sugerida && (
                    <Botao pequeno tipo="secundario" icone="lapis" onClick={() => edita(n)}>
                      {t('library.review.editFirst')}
                    </Botao>
                  )}
                  <Botao
                    pequeno
                    tipo="fantasma"
                    onClick={() => age(() => api.revisaNota(ws, n.id, 'descartar'))}
                  >
                    {t('library.review.discard')}
                  </Botao>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
