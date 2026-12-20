import type { Agente } from '@broto/tipos'
import { corAgente } from '@broto/tokens'
import { useState } from 'react'
import { api, type Membro, type UsoEquipe } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { juntaNomes } from '../../comum/time'
import { useCarrega } from '../../ganchos/carga'
import { avisa, avisaErro } from '../../primitivas/Avisos'
import { Broto } from '../../primitivas/Broto'
import { Escolha } from '../../primitivas/Escolha'
import { EscolheCor } from '../../primitivas/EscolheCor'
import { AvatarPessoa, dinheiro, MarcaSetor, NOME_CARGO } from '../../primitivas/Gente'
import { Menu } from '../../primitivas/Menu'
import { Modal } from '../../primitivas/Modal'

export function NovoSetor({ agentes: iniciais = [], fecha }: { agentes?: Agente[]; fecha: () => void }) {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [nome, setNome] = useState('')
  const [cor, setCor] = useState('violet')
  const [resp, setResp] = useState(eu)
  const [sel, setSel] = useState<Set<string>>(new Set(iniciais.map((a) => a.id)))
  const [erro, setErro] = useState('')
  if (!painel) return null
  const cria = async () => {
    if (!nome.trim()) {
      setErro('Dê um nome ao setor.')
      return
    }
    try {
      const s = await api.criaSetor(ws, {
        nome: nome.trim(),
        cor,
        responsavelId: resp || null,
        agentes: [...sel],
      })
      avisa(
        sel.size
          ? `Setor ${s.nome} criado com ${juntaNomes(painel.agentes.filter((a) => sel.has(a.id)).map((a) => a.nome))}.`
          : `Setor ${s.nome} criado.`,
        { desfazer: () => api.apagaSetor(ws, s.id).then(() => {}) },
      )
      fecha()
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  return (
    <Modal
      titulo="Novo setor"
      texto="Uma área do time (Vendas, Suporte…) com quem cuida dela e os agentes que trabalham ali."
      fecha={fecha}
      rodape={
        <>
          {erro && <span className="erro-texto pequeno">{erro}</span>}
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={fecha}>
            Cancelar
          </button>
          <button type="button" className="botao botao-principal" onClick={cria}>
            Criar setor
          </button>
        </>
      }
    >
      <form
        className="form-setor"
        onSubmit={(e) => {
          e.preventDefault()
          cria()
        }}
      >
        <label className="campo">
          <span className="campo-rotulo">Nome</span>
          <input
            value={nome}
            maxLength={40}
            placeholder="Ex.: Vendas"
            onChange={(e) => setNome(e.target.value)}
            required
          />
        </label>
        <div className="campo">
          <span className="campo-rotulo">Cor</span>
          <EscolheCor cor={cor} muda={setCor} />
        </div>
        <div className="campo">
          <span className="campo-rotulo">Quem cuida</span>
          <Escolha
            rotulo="Responsável pelo setor"
            valor={resp}
            muda={setResp}
            cheia
            opcoes={[
              { valor: '', rotulo: 'Ninguém por enquanto' },
              ...painel.membros.map((m) => ({
                valor: m.id,
                rotulo: m.id === eu ? `${m.nome} (você)` : m.nome,
                sub: NOME_CARGO[m.cargo],
                marca: <AvatarPessoa nome={m.nome} tamanho={18} />,
              })),
            ]}
          />
        </div>
        {painel.agentes.length > 0 && (
          <fieldset className="campo">
            <legend className="campo-rotulo">Agentes</legend>
            <div className="escolhe-agentes">
              {painel.agentes.map((a) => {
                const atual = painel.setores.find((s) => s.id === a.setorId)
                return (
                  <label key={a.id} className={`escolhe-agente ${sel.has(a.id) ? 'sel' : ''}`}>
                    <input
                      type="checkbox"
                      className="caixinha"
                      checked={sel.has(a.id)}
                      onChange={() =>
                        setSel((s) => {
                          const n = new Set(s)
                          if (n.has(a.id)) n.delete(a.id)
                          else n.add(a.id)
                          return n
                        })
                      }
                    />
                    <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={22} />
                    <span className="escolhe-agente-nomes">
                      <strong>{a.nome}</strong>
                      <span className="discreto pequeno">
                        {atual ? `hoje em ${atual.nome}` : a.funcao || 'sem setor'}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>
        )}
      </form>
    </Modal>
  )
}

export function ListaPessoas() {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [uso, setUso] = useState<UsoEquipe | null>(null)
  const [editando, setEditando] = useState<Membro | null>(null)
  useCarrega(() => {
    api
      .usoEquipe(ws)
      .then(setUso)
      .catch(() => {})
  }, [ws])
  if (!painel) return null
  const gerencia = painel.permissoes.includes('pessoas.gerenciar')
  return (
    <>
      <div className="tabela-equipe tabela-pessoas">
        <div className="te-cabeca">
          <span>Pessoa</span>
          <span>Cargos</span>
          <span className="te-so-largo">Lidera</span>
          <span>Cuida de</span>
          <span>Uso do mês</span>
          <span className="te-acoes" />
        </div>
        {painel.membros.map((m) => {
          const u = uso?.pessoas.find((x) => x.pessoaId === m.id)
          const cuida = painel.agentes.filter((a) => a.responsavelId === m.id)
          const lidera = painel.setores.filter((s) => s.responsavelId === m.id || s.substitutoId === m.id)
          return (
            <div key={m.id} className="te-linha">
              <span className="te-agente">
                <AvatarPessoa nome={m.nome} tamanho={30} voce={m.id === eu} />
                <span className="te-nomes">
                  <strong>{m.id === eu ? `${m.nome} (você)` : m.nome}</strong>
                  <span className="discreto pequeno">{m.email}</span>
                </span>
              </span>
              <span className="te-cargos">
                <span className={`chip-cargo cargo-${m.cargo}`}>{NOME_CARGO[m.cargo]}</span>
                {m.cargos.map((id) => {
                  const c = painel.cargosTime.find((x) => x.id === id)
                  return c ? (
                    <span key={id} className="chip-cargo" style={{ '--cor-chip': corAgente[c.cor] } as never}>
                      <MarcaSetor setor={c} tamanho={7} /> {c.nome}
                    </span>
                  ) : null
                })}
              </span>
              <span className="te-so-largo">
                {lidera.length ? (
                  lidera.map((s) => (
                    <span key={s.id} className="chip-setor">
                      <MarcaSetor setor={s} tamanho={8} /> {s.nome}
                      {s.substitutoId === m.id && s.responsavelId !== m.id && (
                        <span className="discreto"> · substituto</span>
                      )}
                    </span>
                  ))
                ) : (
                  <span className="discreto">—</span>
                )}
              </span>
              <span className="te-brotos">
                {cuida.length ? (
                  <span className="pilha-brotos" data-dica={cuida.map((a) => a.nome).join(', ')}>
                    {cuida.slice(0, 5).map((a) => (
                      <Broto
                        key={a.id}
                        cor={a.cor}
                        agenteId={a.id}
                        expressao={a.expressao}
                        estado={a.estado}
                        tamanho={22}
                      />
                    ))}
                    {cuida.length > 5 && <span className="chip-mais">+{cuida.length - 5}</span>}
                  </span>
                ) : (
                  <span className="discreto">—</span>
                )}
              </span>
              <span>
                {u ? <BarraUso gasto={u.gastoMes} limite={u.limite} /> : <span className="discreto">—</span>}
              </span>
              <span className="te-acoes">
                <Menu
                  rotulo={`Opções de ${m.nome}`}
                  itens={[
                    ...(gerencia
                      ? [{ rotulo: 'Mudar cargos', icone: 'escudo', faz: () => setEditando(m) }]
                      : []),
                    { rotulo: 'Ver uso', icone: 'grafico', faz: () => vai(`/w/${ws}/equipe/governanca`) },
                    ...(cuida.length
                      ? [
                          {
                            rotulo: `Organograma de ${m.nome.split(' ')[0]}`,
                            icone: 'grade',
                            faz: () => vai(`/w/${ws}/equipe/organograma`),
                          },
                        ]
                      : []),
                  ]}
                />
              </span>
            </div>
          )
        })}
      </div>
      {editando && <CargosDaPessoa membro={editando} fecha={() => setEditando(null)} />}
    </>
  )
}

export function BarraUso({ gasto, limite }: { gasto: number; limite: number | null }) {
  const pct = limite ? Math.min(1, gasto / limite) : 0
  const nivel = !limite ? 'livre' : pct >= 1 ? 'no-limite' : pct >= 0.8 ? 'perto' : 'ok'
  return (
    <span className={`uso-pessoa nivel-${nivel}`}>
      <span className="uso-pessoa-textos">
        <strong>≈ {dinheiro(gasto)}</strong>
        <span className="discreto">{limite ? ` de ${dinheiro(limite)}` : ' · sem teto'}</span>
      </span>
      {limite !== null && (
        // biome-ignore lint/a11y/useSemanticElements: barra própria; o <meter> do navegador não se pinta igual em todos
        <span
          className="uso-pessoa-trilho"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={limite}
          aria-valuenow={Math.round(gasto * 100) / 100}
          aria-label="Uso do limite do mês"
        >
          <span style={{ width: `${Math.max(2, pct * 100)}%` }} />
        </span>
      )}
    </span>
  )
}

export function CargosDaPessoa({ membro, fecha }: { membro: Membro; fecha: () => void }) {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const [sel, setSel] = useState(new Set(membro.cargos))
  if (!painel) return null
  const meus = new Set(painel.permissoes)
  const salva = async () => {
    try {
      const antes = membro.cargos
      await api.mudaCargosDe(ws, membro.id, [...sel])
      avisa(`Cargos de ${membro.nome} atualizados.`, {
        desfazer: () => api.mudaCargosDe(ws, membro.id, antes).then(() => {}),
      })
      fecha()
    } catch (e) {
      avisaErro(e)
    }
  }
  return (
    <Modal
      titulo={`Cargos de ${membro.nome}`}
      texto={`${NOME_CARGO[membro.cargo]} no workspace. Cada cargo soma permissões ao que todo o time já pode.`}
      fecha={fecha}
      rodape={
        <>
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={fecha}>
            Cancelar
          </button>
          <button type="button" className="botao botao-principal" onClick={salva}>
            Salvar
          </button>
        </>
      }
    >
      {painel.cargosTime.length === 0 ? (
        <p className="discreto">
          Ainda não há cargos do time. Crie em{' '}
          <button type="button" className="link-botao" onClick={() => vai(`/w/${ws}/ajustes/cargos`)}>
            Configurações › Cargos
          </button>
          .
        </p>
      ) : (
        <div className="lista-marcavel">
          {painel.cargosTime.map((c) => {
            const naoPosso = c.permissoes.some((p) => !meus.has(p)) && !membro.cargos.includes(c.id)
            return (
              <label key={c.id} className={`linha-marcavel ${naoPosso ? 'desativada' : ''}`}>
                <input
                  type="checkbox"
                  className="caixinha"
                  disabled={naoPosso}
                  checked={sel.has(c.id)}
                  onChange={() =>
                    setSel((s) => {
                      const n = new Set(s)
                      if (n.has(c.id)) n.delete(c.id)
                      else n.add(c.id)
                      return n
                    })
                  }
                />
                <MarcaSetor setor={c} />
                <span className="linha-marcavel-textos">
                  <strong>{c.nome}</strong>
                  <span className="discreto pequeno">
                    {naoPosso
                      ? 'Dá coisas que você não pode dar'
                      : c.descricao ||
                        `${c.permissoes.length} ${c.permissoes.length === 1 ? 'permissão' : 'permissões'}`}
                  </span>
                </span>
              </label>
            )
          })}
        </div>
      )}
    </Modal>
  )
}
