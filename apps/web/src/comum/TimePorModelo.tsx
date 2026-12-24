import { type ModelMember, TEAM_MODELS, type TeamModel } from '@broto/types'
import { type KeyboardEvent, useId, useRef, useState } from 'react'
import { api, ErroApi } from '../cliente/api'
import { vai } from '../cliente/rota'
import { useEstado, usePode } from '../cliente/store'
import { useCarrega } from '../ganchos/carga'
import { avisa } from '../primitivas/Avisos'
import { Broto } from '../primitivas/Broto'
import { Botao, Interruptor } from '../primitivas/base'
import { Esqueleto, Falha } from '../primitivas/Estados'
import { Icone } from '../primitivas/Icone'
import { Modal } from '../primitivas/Modal'
import { type Chave, useT } from './i18n'
import { juntaNomes } from './time'
import { entra, erroDoNome, type Linha, linhasDoModelo, temNome, timeCompleto } from './timeModelo'

type Id = TeamModel['id']

const TEXTOS: Record<
  Id,
  { titulo: Chave; frase: Chave; setor: Chave; curto: Chave; papeis: Record<string, Chave> }
> = {
  desenvolvimento: {
    titulo: 'team.template.dev.title',
    frase: 'team.template.dev.text',
    setor: 'team.template.dev.department',
    curto: 'team.template.dev.title',
    papeis: {
      Paula: 'team.template.role.productManager',
      Teo: 'team.template.role.dev',
      Bia: 'team.template.role.qa',
    },
  },
  atendimento: {
    titulo: 'team.template.support.title',
    frase: 'team.template.support.text',
    setor: 'team.template.support.department',
    curto: 'team.template.support.title',
    papeis: { Lia: 'team.template.role.support', Ana: 'team.template.role.research' },
  },
  marketing: {
    titulo: 'team.template.marketing.title',
    frase: 'team.template.marketing.text',
    setor: 'team.template.marketing.department',
    curto: 'team.template.marketing.title',
    papeis: { Max: 'team.template.role.content', Rui: 'team.template.role.campaigns' },
  },
}

export function usePodeMontarTime() {
  const organiza = usePode('equipe.organizar')
  const cria = usePode('agentes.criar')
  return organiza && cria
}

export function ChipsDeTime() {
  const { t } = useT()
  const pode = usePodeMontarTime()
  const semSetor = useEstado((e) => e.painel?.setores.length === 0)
  const [aberto, setAberto] = useState<Id | null>(null)
  return (
    <>
      {pode && semSetor && (
        <fieldset className="chips-time">
          <legend>{t('team.template.start')}</legend>
          {TEAM_MODELS.map((m) => (
            <Botao key={m.id} pequeno onClick={() => setAberto(m.id)}>
              {t(TEXTOS[m.id].curto)}
            </Botao>
          ))}
        </fieldset>
      )}
      {aberto && <TimePorModelo inicial={aberto} fecha={() => setAberto(null)} />}
    </>
  )
}

export function TimePorModelo({ inicial, fecha }: { inicial?: Id; fecha: () => void }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [nomes, setNomes] = useState<string[] | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [tentativa, setTentativa] = useState(0)
  const [escolhido, setEscolhido] = useState<Id | null>(inicial ?? null)
  const [revisando, setRevisando] = useState(Boolean(inicial))
  const [trocas, setTrocas] = useState(0)
  const [linhas, setLinhas] = useState<Linha[]>(() => {
    const m = TEAM_MODELS.find((x) => x.id === inicial)
    return m ? linhasDoModelo(m) : []
  })
  const [setor, setSetor] = useState(() => (inicial ? t(TEXTOS[inicial].setor) : ''))
  const [criando, setCriando] = useState(false)
  const [erro, setErro] = useState('')
  const setores = useEstado((e) => e.painel?.setores)
  const idAviso = useId()

  useCarrega(
    (vivo) =>
      api
        .modelosDeTime(ws)
        .then((r) => {
          if (!vivo()) return
          setNomes(r.names)
          setFalhou(false)
        })
        .catch(() => vivo() && setFalhou(true)),
    [ws, tentativa],
  )

  const modelo = TEAM_MODELS.find((m) => m.id === escolhido)
  const textos = modelo && TEXTOS[modelo.id]
  const passo2 = revisando && Boolean(modelo)
  const marcados = nomes ? linhas.filter((l) => entra(l, nomes)) : []
  const comErro = nomes ? linhas.some((_, i) => erroDoNome(linhas, i, nomes)) : true
  const departamento = setor.trim()
  const setorExiste = setores?.find((s) => s.nome.toLowerCase() === departamento.toLowerCase())
  const pronto = passo2 && marcados.length > 0 && !comErro && departamento.length > 0

  const revisa = () => {
    if (!modelo) return
    setLinhas(linhasDoModelo(modelo))
    setSetor(t(TEXTOS[modelo.id].setor))
    setRevisando(true)
    setTrocas((n) => n + 1)
  }

  const volta = () => {
    setErro('')
    setRevisando(false)
    setTrocas((n) => n + 1)
  }

  const cria = async () => {
    if (!modelo || !textos || !pronto) return
    setCriando(true)
    setErro('')
    try {
      const r = await api.criaTime(ws, modelo.id, {
        department: departamento,
        members: marcados.map((l) => {
          const papel = textos.papeis[l.modelo]
          return { template: l.modelo, name: l.nome.trim(), ...(papel ? { role: t(papel) } : {}) }
        }),
      })
      fecha()
      vai(`/w/${ws}/equipe/setores`)
      avisa(t('team.template.created', { names: juntaNomes(r.names) }))
    } catch (e) {
      const motivo = e instanceof ErroApi ? ` ${e.message}` : ''
      setErro(`${t('team.template.createFailed')}${motivo}`)
      setCriando(false)
      setTentativa((n) => n + 1)
    }
  }

  return (
    <Modal
      titulo={passo2 ? t('team.template.review.title') : t('team.template.pick.title')}
      texto={passo2 ? t('team.template.review.text') : t('team.template.pick.text')}
      largura="medio"
      preso={criando}
      focaTitulo={trocas}
      fecha={fecha}
      rodape={
        <>
          {erro && (
            <p className="time-erro" role="alert">
              {erro}
            </p>
          )}
          <span className="espaco" />
          {passo2 ? (
            <>
              <Botao tipo="fantasma" disabled={criando} onClick={volta}>
                {t('team.template.back')}
              </Botao>
              <Botao tipo="principal" disabled={!pronto || criando} onClick={cria}>
                {criando ? t('team.template.creating') : t('team.template.create', { n: marcados.length })}
              </Botao>
            </>
          ) : (
            <>
              <Botao tipo="fantasma" onClick={fecha}>
                {t('team.template.cancel')}
              </Botao>
              <Botao tipo="principal" disabled={!modelo || !nomes} onClick={revisa}>
                {t('team.template.continue')}
              </Botao>
            </>
          )}
        </>
      }
    >
      {!nomes && falhou ? (
        <Falha
          nivel="h3"
          titulo={t('team.template.loadFailed')}
          texto=""
          aoTentar={() => {
            setFalhou(false)
            setTentativa((n) => n + 1)
          }}
        />
      ) : !nomes ? (
        <div aria-busy="true" className="time-modelos">
          {TEAM_MODELS.map((m) => (
            <Esqueleto key={m.id} rotulo={t('team.template.loading')} linhas={3} />
          ))}
        </div>
      ) : passo2 && modelo && textos ? (
        <>
          <label className="campo">
            <span className="campo-rotulo">{t('team.template.department')}</span>
            <input
              value={setor}
              maxLength={40}
              disabled={criando}
              aria-describedby={setorExiste ? idAviso : undefined}
              onChange={(e) => setSetor(e.target.value)}
            />
          </label>
          {setorExiste && !criando && (
            <p id={idAviso} className="campo-dica">
              {t('team.template.departmentExists', { name: setorExiste.nome })}
            </p>
          )}
          <ul className="time-pessoas">
            {modelo.membros.map((x, i) => {
              const linha = linhas[i]
              if (!linha) return null
              return (
                <Pessoa
                  key={x.nome}
                  membro={x}
                  papel={textos.papeis[x.nome]}
                  linha={linha}
                  jaTem={temNome(nomes, x.nome)}
                  erro={erroDoNome(linhas, i, nomes)}
                  travado={criando}
                  muda={(nova) => setLinhas((ls) => ls.map((l, j) => (j === i ? nova : l)))}
                />
              )
            })}
          </ul>
        </>
      ) : (
        <Modelos nomes={nomes} escolhido={escolhido} escolhe={setEscolhido} />
      )}
    </Modal>
  )
}

function Modelos({
  nomes,
  escolhido,
  escolhe,
}: {
  nomes: string[]
  escolhido: Id | null
  escolhe: (id: Id) => void
}) {
  const { t } = useT()
  const grupo = useRef<HTMLDivElement>(null)
  const livres = TEAM_MODELS.filter((m) => !timeCompleto(m, nomes))
  const naOrdem = livres.some((m) => m.id === escolhido) ? escolhido : livres[0]?.id

  const setas = (e: KeyboardEvent, id: Id) => {
    const passo = ['ArrowDown', 'ArrowRight'].includes(e.key)
      ? 1
      : ['ArrowUp', 'ArrowLeft'].includes(e.key)
        ? -1
        : 0
    if (!passo) return
    e.preventDefault()
    const i = livres.findIndex((m) => m.id === id)
    const proximo = livres[(i + passo + livres.length) % livres.length]
    if (!proximo) return
    escolhe(proximo.id)
    grupo.current?.querySelector<HTMLElement>(`[data-modelo="${proximo.id}"]`)?.focus()
  }

  return (
    <div className="time-modelos" role="radiogroup" aria-label={t('team.template.pick.title')} ref={grupo}>
      {TEAM_MODELS.map((m) => {
        const completo = timeCompleto(m, nomes)
        const marcado = escolhido === m.id && !completo
        return (
          <Botao
            key={m.id}
            role="radio"
            className="time-modelo"
            data-modelo={m.id}
            aria-checked={marcado}
            disabled={completo}
            tabIndex={naOrdem === m.id ? 0 : -1}
            onClick={() => escolhe(m.id)}
            onKeyDown={(e) => setas(e, m.id)}
          >
            <span className="time-modelo-topo">
              <strong>{t(TEXTOS[m.id].titulo)}</strong>
              {marcado && <Icone nome="ok" tamanho={16} />}
            </span>
            <span className="time-modelo-frase">{t(TEXTOS[m.id].frase)}</span>
            <span className="time-modelo-gente">
              {m.membros.map((x) => {
                const papel = TEXTOS[m.id].papeis[x.nome]
                return (
                  <span key={x.nome}>
                    <Broto cor={x.cor} tamanho={20} />
                    {x.nome}
                    {papel ? ` · ${t(papel)}` : ''}
                  </span>
                )
              })}
            </span>
            {completo && <span className="time-modelo-frase">{t('team.template.complete')}</span>}
          </Botao>
        )
      })}
    </div>
  )
}

function Pessoa({
  membro: x,
  papel,
  linha,
  jaTem,
  erro,
  travado,
  muda,
}: {
  membro: ModelMember
  papel: Chave | undefined
  linha: Linha
  jaTem: boolean
  erro: ReturnType<typeof erroDoNome>
  travado: boolean
  muda: (l: Linha) => void
}) {
  const { t } = useT()
  const id = useId()
  const ligado = linha.ligado && !jaTem
  const nomeDoPapel = papel ? t(papel) : x.funcao
  const acesso =
    x.acessos?.comandos === 'escrever'
      ? x.acessos.arquivos === 'escrever'
        ? t('team.template.access.commandsFiles')
        : t('team.template.access.commands')
      : null
  return (
    <li className={`time-pessoa ${ligado ? '' : 'fora'}`}>
      <Broto cor={x.cor} tamanho={28} />
      <input
        value={linha.nome}
        maxLength={40}
        disabled={!ligado || travado}
        aria-label={t('team.template.nameOf', { role: nomeDoPapel })}
        aria-invalid={Boolean(erro)}
        aria-describedby={erro ? id : undefined}
        onChange={(e) => muda({ ...linha, nome: e.target.value })}
      />
      <span className="time-papel">{nomeDoPapel}</span>
      {acesso && <span className="etiqueta papel-neutro">{acesso}</span>}
      <Interruptor
        ligado={ligado}
        desligado={jaTem || travado}
        rotulo={t('team.template.include', { name: linha.nome || x.nome })}
        muda={(v) => muda({ ...linha, ligado: v })}
      />
      {jaTem && <p className="time-nota campo-dica">{t('team.template.alreadyHere')}</p>}
      {erro && (
        <p id={id} className="time-nota erro-texto">
          {t(`team.template.error.${erro}`)}
        </p>
      )}
    </li>
  )
}
