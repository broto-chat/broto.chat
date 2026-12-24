import { PERMISSION_GROUPS, type Permission, type TeamRole } from '@broto/types'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { reload, useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { Broto } from '../../primitivas/Broto'
import { Button, Interruptor } from '../../primitivas/base'
import { ChooseColor } from '../../primitivas/ChooseColor'
import { Icon } from '../../primitivas/Icon'
import { Confirm, Modal } from '../../primitivas/Modal'
import { noticesNotify, notifyError } from '../../primitivas/Notices'
import { AvatarPerson, DepartmentMark } from '../../primitivas/People'
import { AbasDePessoas } from './AbasDePessoas'
import { TopoAjustes } from './TopoAjustes'

type Sel = 'todos' | 'owner' | 'admin' | string

export function CargosSecao() {
  const { t, plural } = useT()
  const painel = useEstado((e) => e.painel)
  const [sel, setSel] = useState<Sel>('todos')
  const [novo, setNovo] = useState(false)
  if (!painel) return null
  const gerencia = painel.permissoes.includes('cargos.gerenciar')
  const membros = painel.membros
  const n = (f: (m: (typeof membros)[number]) => boolean) => membros.filter(f).length
  const itens: { id: Sel; nome: string; sub: string; cor: string }[] = [
    {
      id: 'todos',
      nome: t('settings.roles.all.name'),
      sub: plural('settings.roles.all.sub', painel.membros.length),
      cor: 'vert',
    },
    {
      id: 'owner',
      nome: t('settings.roles.owner.name'),
      sub: t('settings.roles.owner.sub', { n: n((m) => m.cargo === 'owner') }),
      cor: 'ouro',
    },
    {
      id: 'admin',
      nome: t('settings.roles.admin.name'),
      sub: t('settings.roles.admin.sub', { n: n((m) => m.cargo === 'admin') }),
      cor: 'bleu',
    },
    ...painel.cargosTime.map((c) => ({
      id: c.id,
      nome: c.nome,
      sub: plural('settings.roles.custom.sub', c.permissoes.length, {
        membros: n((m) => m.cargos.includes(c.id)),
      }),
      cor: c.cor,
    })),
  ]
  const atual = itens.find((i) => i.id === sel) ?? itens[0]
  return (
    <>
      <TopoAjustes titulo={t('settings.nav.people')} texto={t('settings.people.intro')}>
        {gerencia && (
          <Button tipo="principal" onClick={() => setNovo(true)}>
            {t('settings.roles.new')}
          </Button>
        )}
      </TopoAjustes>
      <AbasDePessoas atual="cargos" />
      <p className="nota-cargos discreto pequeno">
        <Icon nome="bot" tamanho={13} /> {t('settings.roles.peopleNote')}
      </p>
      <div className="cargos">
        <nav className="cargos-lista" aria-label={t('settings.roles.title')}>
          {itens.map((i) => (
            <button
              key={i.id}
              type="button"
              className={`cargos-item ${atual?.id === i.id ? 'sel' : ''}`}
              aria-current={atual?.id === i.id ? 'true' : undefined}
              onClick={() => setSel(i.id)}
            >
              <DepartmentMark setor={{ cor: i.cor }} />
              <span>
                <strong>{i.nome}</strong>
                <span className="discreto pequeno">{i.sub}</span>
              </span>
            </button>
          ))}
        </nav>
        {atual && <DetalheCargo key={atual.id} id={atual.id} voltar={() => setSel('todos')} />}
      </div>
      {novo && (
        <NovoCargo
          fecha={() => setNovo(false)}
          criado={(c) => {
            setNovo(false)
            setSel(c.id)
          }}
        />
      )}
    </>
  )
}

function DetalheCargo({ id, voltar }: { id: Sel; voltar: () => void }) {
  const { t, plural } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const [aba, setAba] = useState<'permissoes' | 'pessoas' | 'agentes'>('permissoes')
  const [edita, setEdita] = useState(false)
  const [apaga, setApaga] = useState(false)
  if (!painel) return null
  const gerencia = painel.permissoes.includes('cargos.gerenciar')
  const meus = new Set(painel.permissoes)
  const proprio = painel.cargosTime.find((c) => c.id === id)
  const base = painel.workspace.ajustes.permissoesTodos
  const fixo = id === 'owner' || id === 'admin'
  const tem = (p: Permission) =>
    fixo ? true : id === 'todos' ? base.includes(p) : (proprio?.permissoes.includes(p) ?? false)
  const nome =
    proprio?.nome ??
    (id === 'todos'
      ? t('settings.roles.all.name')
      : id === 'owner'
        ? t('settings.roles.owner.name')
        : t('settings.roles.admin.name'))

  const alterna = async (p: Permission, liga: boolean) => {
    try {
      if (id === 'todos') {
        const antes = base
        const nova = liga ? [...base, p] : base.filter((x) => x !== p)
        await api.ajusta(ws, { ajustes: { permissoesTodos: nova } })
        await reload()
        noticesNotify(liga ? t('settings.roles.gainedAll') : t('settings.roles.lostAll'), {
          desfazer: async () => {
            await api.ajusta(ws, { ajustes: { permissoesTodos: antes } })
            await reload()
          },
        })
      } else if (proprio) {
        const antes = proprio.permissoes
        await api.mudaCargoTime(ws, proprio.id, {
          permissoes: liga ? [...antes, p] : antes.filter((x) => x !== p),
        })
        noticesNotify(t(liga ? 'settings.roles.gained' : 'settings.roles.lost', { nome: proprio.nome }), {
          desfazer: () => api.mudaCargoTime(ws, proprio.id, { permissoes: antes }).then(() => {}),
        })
      }
    } catch (e) {
      notifyError(e)
    }
  }

  const pessoas = painel.membros.filter((m) =>
    id === 'todos' ? true : id === 'owner' || id === 'admin' ? m.cargo === id : m.cargos.includes(id),
  )

  return (
    <section className="cargo-detalhe">
      <header className="cargo-detalhe-topo">
        <DepartmentMark
          setor={{ cor: proprio?.cor ?? (id === 'owner' ? 'ouro' : id === 'admin' ? 'bleu' : 'vert') }}
          tamanho={14}
        />
        <div>
          <h2>{nome}</h2>
          <p className="discreto pequeno">
            {id === 'todos'
              ? t('settings.roles.desc.all')
              : id === 'owner'
                ? t('settings.roles.desc.owner')
                : id === 'admin'
                  ? t('settings.roles.desc.admin')
                  : proprio?.descricao || t('settings.roles.desc.custom')}
          </p>
        </div>
        {proprio && gerencia && (
          <>
            <button type="button" className="botao botao-fantasma botao-p" onClick={() => setEdita(true)}>
              <Icon nome="lapis" tamanho={14} /> {t('settings.roles.edit')}
            </button>
            <button
              type="button"
              className="botao botao-fantasma botao-p perigo"
              onClick={() => setApaga(true)}
            >
              <Icon nome="lixo" tamanho={14} /> {t('settings.roles.delete')}
            </button>
          </>
        )}
      </header>
      <nav className="abas-pagina" aria-label={t('settings.roles.sectionsOf', { nome })}>
        {(
          [
            ['permissoes', t('settings.roles.tab.permissions')],
            ['pessoas', t('settings.roles.tab.people', { n: pessoas.length })],
            ['agentes', t('settings.roles.tab.agents')],
          ] as const
        ).map(([k, rotulo]) => (
          <button
            key={k}
            type="button"
            className={aba === k ? 'sel' : ''}
            aria-current={aba === k ? 'true' : undefined}
            onClick={() => setAba(k)}
          >
            {rotulo}
          </button>
        ))}
      </nav>

      {aba === 'permissoes' &&
        PERMISSION_GROUPS.map((g) => (
          <div key={g.titulo} className="grupo-permissoes">
            <p className="grupo-permissoes-titulo">{g.titulo}</p>
            {g.itens.map((p) => {
              const daBase = id !== 'todos' && !fixo && base.includes(p.id)
              const ligado = tem(p.id) || daBase
              const naoPosso = !meus.has(p.id)
              const travado = fixo || !gerencia || daBase || (naoPosso && !ligado)
              return (
                <div key={p.id} className={`linha-permissao ${travado ? 'travada' : ''}`}>
                  <span className="linha-permissao-textos">
                    <strong>{p.titulo}</strong>
                    <span className="discreto pequeno">{p.descricao}</span>
                  </span>
                  {daBase && <span className="etiqueta papel-neutro">{t('settings.roles.fromAll')}</span>}
                  {naoPosso && !fixo && !daBase && (
                    <span className="etiqueta papel-atencao" data-dica={t('settings.roles.noGiving')}>
                      {t('settings.roles.onlyWhoHas')}
                    </span>
                  )}
                  <Interruptor rotulo={p.titulo} ligado={ligado} muda={(v) => !travado && alterna(p.id, v)} />
                </div>
              )
            })}
          </div>
        ))}

      {aba === 'pessoas' && <PessoasDoCargo id={id} />}
      {aba === 'agentes' && <AgentesDoCargo id={id} />}

      {edita && proprio && <EditaCargo cargo={proprio} fecha={() => setEdita(false)} />}
      {apaga && proprio && (
        <Confirm
          titulo={t('settings.roles.deleteTitle', { nome: proprio.nome })}
          texto={plural('settings.roles.deleteText', pessoas.length)}
          acao={t('settings.roles.deleteAction')}
          fecha={() => setApaga(false)}
          confirma={async () => {
            try {
              await api.apagaCargoTime(ws, proprio.id)
              noticesNotify(t('settings.roles.deleted', { nome: proprio.nome }))
              voltar()
            } catch (e) {
              notifyError(e)
            }
          }}
        />
      )}
    </section>
  )
}

function PessoasDoCargo({ id }: { id: Sel }) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  if (!painel) return null
  const proprio = painel.cargosTime.find((c) => c.id === id)
  const gerencia = painel.permissoes.includes('pessoas.gerenciar')
  if (!proprio) {
    const lista = painel.membros.filter((m) => (id === 'todos' ? true : m.cargo === id))
    return (
      <div className="lista-marcavel">
        {lista.map((m) => (
          <div key={m.id} className="linha-marcavel">
            <AvatarPerson nome={m.nome} tamanho={24} voce={m.id === eu} />
            <span className="linha-marcavel-textos">
              <strong>{m.id === eu ? t('settings.roles.you', { nome: m.nome }) : m.nome}</strong>
              <span className="discreto pequeno">{m.email}</span>
            </span>
          </div>
        ))}
        {id !== 'todos' && <p className="discreto pequeno">{t('settings.roles.ownerChanges')}</p>}
      </div>
    )
  }
  const alterna = async (pessoa: string, liga: boolean) => {
    const m = painel.membros.find((x) => x.id === pessoa)
    if (!m) return
    const antes = m.cargos
    try {
      await api.mudaCargosDe(
        ws,
        m.id,
        liga ? [...m.cargos, proprio.id] : m.cargos.filter((x) => x !== proprio.id),
      )
      noticesNotify(
        t(liga ? 'settings.roles.nowIs' : 'settings.roles.noLonger', { nome: m.nome, cargo: proprio.nome }),
        {
          desfazer: () => api.mudaCargosDe(ws, m.id, antes).then(() => {}),
        },
      )
    } catch (e) {
      notifyError(e)
    }
  }
  return (
    <div className="lista-marcavel">
      {painel.membros.map((m) => (
        <label key={m.id} className={`linha-marcavel ${!gerencia ? 'desativada' : ''}`}>
          <input
            type="checkbox"
            className="caixinha"
            disabled={!gerencia}
            checked={m.cargos.includes(proprio.id)}
            onChange={(e) => alterna(m.id, e.target.checked)}
          />
          <AvatarPerson nome={m.nome} tamanho={24} voce={m.id === eu} />
          <span className="linha-marcavel-textos">
            <strong>{m.id === eu ? t('settings.roles.you', { nome: m.nome }) : m.nome}</strong>
            <span className="discreto pequeno">
              {m.cargo === 'member'
                ? m.email
                : t('settings.roles.canDoAll', {
                    cargo:
                      m.cargo === 'owner' ? t('settings.roles.owner.name') : t('settings.roles.admin.name'),
                  })}
            </span>
          </span>
        </label>
      ))}
    </div>
  )
}

function AgentesDoCargo({ id }: { id: Sel }) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  if (!painel) return null
  const chave = id === 'todos' ? 'member' : id
  const fixo = id === 'owner' || id === 'admin'
  const alterna = async (agenteId: string, liga: boolean) => {
    const a = painel.agentes.find((x) => x.id === agenteId)
    if (!a) return
    const antes = a.quemFala
    const cargos = liga ? [...a.quemFala.cargos, chave] : a.quemFala.cargos.filter((x) => x !== chave)
    try {
      await api.mudaAgente(ws, a.id, { quemFala: { ...a.quemFala, todos: false, cargos } })
      noticesNotify(t('settings.roles.speakChanged', { nome: a.nome }), {
        desfazer: () => api.mudaAgente(ws, a.id, { quemFala: antes }).then(() => {}),
      })
    } catch (e) {
      notifyError(e)
    }
  }
  return (
    <div className="lista-marcavel">
      <p className="discreto pequeno">
        {fixo ? t('settings.roles.agents.fixed') : t('settings.roles.agents.hint')}
      </p>
      {painel.agentes.map((a) => {
        const aberto = a.quemFala.todos
        const pode = fixo || aberto || a.quemFala.cargos.includes(chave)
        return (
          <div key={a.id} className="linha-marcavel">
            <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={24} />
            <span className="linha-marcavel-textos">
              <strong>{a.nome}</strong>
              <span className="discreto pequeno">
                {aberto ? t('settings.roles.agents.open') : a.funcao || t('settings.roles.agents.closed')}
              </span>
            </span>
            <Interruptor
              rotulo={t('settings.roles.agents.toggle', { nome: a.nome, cargo: id })}
              ligado={pode}
              muda={(v) => !fixo && !aberto && alterna(a.id, v)}
            />
          </div>
        )
      })}
    </div>
  )
}

function NovoCargo({ fecha, criado }: { fecha: () => void; criado: (c: TeamRole) => void }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [nome, setNome] = useState('')
  const [descricao, setDescricao] = useState('')
  const [cor, setCor] = useState('bleu')
  const [erro, setErro] = useState('')
  const cria = async () => {
    try {
      const c = await api.criaCargoTime(ws, { nome: nome.trim(), descricao, cor })
      noticesNotify(t('settings.roles.created', { nome: c.nome }))
      criado(c)
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  return (
    <Modal
      titulo={t('settings.roles.new')}
      texto={t('settings.roles.new.hint')}
      fecha={fecha}
      rodape={
        <>
          {erro && <span className="erro-texto pequeno">{erro}</span>}
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={fecha}>
            {t('settings.roles.cancel')}
          </button>
          <button type="button" className="botao botao-principal" disabled={!nome.trim()} onClick={cria}>
            {t('settings.roles.create')}
          </button>
        </>
      }
    >
      <form
        className="form-setor"
        onSubmit={(e) => {
          e.preventDefault()
          if (nome.trim()) cria()
        }}
      >
        <label className="campo">
          <span className="campo-rotulo">{t('settings.roles.field.name')}</span>
          <input
            value={nome}
            maxLength={40}
            placeholder={t('settings.roles.field.namePlaceholder')}
            onChange={(e) => setNome(e.target.value)}
            required
          />
        </label>
        <label className="campo">
          <span className="campo-rotulo">{t('settings.roles.field.purpose')}</span>
          <input
            value={descricao}
            maxLength={200}
            placeholder={t('settings.roles.field.optional')}
            onChange={(e) => setDescricao(e.target.value)}
          />
        </label>
        <div className="campo">
          <span className="campo-rotulo">{t('settings.roles.field.color')}</span>
          <ChooseColor cor={cor} muda={setCor} />
        </div>
      </form>
    </Modal>
  )
}

function EditaCargo({ cargo, fecha }: { cargo: TeamRole; fecha: () => void }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [nome, setNome] = useState(cargo.nome)
  const [descricao, setDescricao] = useState(cargo.descricao)
  const [cor, setCor] = useState(cargo.cor)
  const [erro, setErro] = useState('')
  const salva = async () => {
    try {
      await api.mudaCargoTime(ws, cargo.id, { nome: nome.trim(), descricao, cor })
      fecha()
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  return (
    <Modal
      titulo={t('settings.roles.editTitle', { nome: cargo.nome })}
      fecha={fecha}
      rodape={
        <>
          {erro && <span className="erro-texto pequeno">{erro}</span>}
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={fecha}>
            {t('settings.roles.cancel')}
          </button>
          <button type="button" className="botao botao-principal" disabled={!nome.trim()} onClick={salva}>
            {t('settings.roles.save')}
          </button>
        </>
      }
    >
      <form
        className="form-setor"
        onSubmit={(e) => {
          e.preventDefault()
          salva()
        }}
      >
        <label className="campo">
          <span className="campo-rotulo">{t('settings.roles.field.name')}</span>
          <input value={nome} maxLength={40} onChange={(e) => setNome(e.target.value)} required />
        </label>
        <label className="campo">
          <span className="campo-rotulo">{t('settings.roles.field.purpose')}</span>
          <input value={descricao} maxLength={200} onChange={(e) => setDescricao(e.target.value)} />
        </label>
        <div className="campo">
          <span className="campo-rotulo">{t('settings.roles.field.color')}</span>
          <ChooseColor cor={cor} muda={setCor} />
        </div>
      </form>
    </Modal>
  )
}
