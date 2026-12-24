import type { Skill, SkillReview } from '@broto/types'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { Botao } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { OrigemDaHabilidade, PedidosDaHabilidade, TextoDaHabilidade } from './LeituraHabilidade'

export function ParaRevisar({
  ativou,
  descarta,
}: {
  ativou: (h: Skill) => void
  descarta: (h: Skill) => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [propostas, setPropostas] = useState<Skill[]>([])
  const [aberta, setAberta] = useState('')
  const [erro, setErro] = useState('')
  useCarrega(
    async (vivo) => {
      try {
        const todas = await api.habilidades(ws)
        if (vivo()) setPropostas(todas.filter((h) => h.estado === 'proposed'))
      } catch (x) {
        if (vivo()) setErro((x as Error).message)
      }
    },
    [ws],
    { aviso: (a) => a.tipo === 'habilidade' },
  )
  if (erro) return <p className="erro-texto">{erro}</p>
  if (!propostas.length) return null
  return (
    <section className="habilidades-revisar">
      <header>
        <h2>{t('library.skills.toReview')}</h2>
        <span>{t('library.skills.toReviewHint')}</span>
      </header>
      <ul>
        {propostas.map((h) => (
          <li key={h.id}>
            <div className="habilidade-topo">
              <span className="habilidade-caixa" aria-hidden="true">
                <Icone nome="raio" tamanho={16} />
              </span>
              <div>
                <h3>{h.titulo}</h3>
                <code>/{h.nome}</code>
              </div>
              <Botao
                pequeno
                aria-expanded={aberta === h.id}
                aria-label={t(aberta === h.id ? 'library.skills.closeOne' : 'library.skills.readOne', {
                  name: h.nome,
                })}
                onClick={() => setAberta(aberta === h.id ? '' : h.id)}
              >
                {aberta === h.id ? t('library.skills.closeText') : t('library.skills.read')}
              </Botao>
            </div>
            {h.descricao && <p>{h.descricao}</p>}
            {h.origem && <OrigemDaHabilidade origem={h.origem} />}
            {aberta === h.id && (
              <Leitura
                key={h.atualizadoEm}
                habilidade={h}
                ativou={() => ativou(h)}
                descarta={() => descarta(h)}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function Leitura({
  habilidade,
  ativou,
  descarta,
}: {
  habilidade: Skill
  ativou: () => void
  descarta: () => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [revisao, setRevisao] = useState<SkillReview | null>(null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  useCarrega(
    async (vivo) => {
      try {
        const r = await api.revisaoHabilidade(ws, habilidade.id)
        if (vivo()) setRevisao(r)
      } catch (x) {
        if (vivo()) setErro((x as Error).message)
      }
    },
    [ws, habilidade.id],
  )
  const ativa = async () => {
    setErro('')
    setOcupado(true)
    try {
      await api.ativaHabilidade(ws, habilidade.id)
      ativou()
    } catch (x) {
      setErro((x as Error).message)
      setOcupado(false)
    }
  }
  return (
    <>
      {revisao && (
        <>
          <PedidosDaHabilidade pede={revisao.pede} linhas={revisao.linhas} />
          <TextoDaHabilidade {...revisao} />
        </>
      )}
      {erro && <p className="erro-texto">{erro}</p>}
      <div className="linha">
        <span className="espaco" />
        <Botao tipo="fantasma" pequeno onClick={descarta}>
          {t('library.skills.discard')}
        </Botao>
        <Botao tipo="principal" pequeno icone="ok" disabled={!revisao || ocupado} onClick={ativa}>
          {t('library.skills.activate')}
        </Botao>
      </div>
    </>
  )
}
