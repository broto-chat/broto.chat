import type { Machine } from '@broto/types'
import { type FormEvent, useState } from 'react'
import { api } from '../../cliente/api'
import { recarrega, useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { Comando, EstadoMaquina, maquinaDoAgente, NOME_TIPO, TIPOS } from '../../comum/maquinas'
import { Broto } from '../../primitivas/Broto'
import { Botao } from '../../primitivas/base'
import { Escolha } from '../../primitivas/Escolha'
import { Icone } from '../../primitivas/Icone'
import { Menu } from '../../primitivas/Menu'
import { DetalheMaquina } from './maquinas/DetalheMaquina'
import { NovaNaNuvem } from './maquinas/NovaNaNuvem'
import { TopoAjustes } from './TopoAjustes'

export function MaquinasSecao() {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const [nova, setNova] = useState<Machine['tipo'] | null>(null)
  const [nome, setNome] = useState('')
  const [erro, setErro] = useState('')
  const [erroPadrao, setErroPadrao] = useState('')
  const [comando, setComando] = useState<{ maquinaId: string; comando: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [aberta, setAberta] = useState<string | null>(null)
  if (!painel) return null
  const ws = painel.workspace.id
  const pode = painel.permissoes.includes('maquinas.gerenciar')

  const cria = async (e: FormEvent) => {
    e.preventDefault()
    if (!nova || nova === 'cloud') return
    setErro('')
    setOcupado(true)
    try {
      const r = await api.criaMaquina(ws, {
        nome: nome || TIPOS.find((x) => x.tipo === nova)?.titulo || t('settings.machines.defaultName'),
        tipo: nova,
      })
      if (r.comando) setComando({ maquinaId: r.maquina.id, comando: r.comando })
      setNova(null)
      setNome('')
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  const escolheTipo = (tipo: Machine['tipo']) => {
    setNova(tipo)
    setNome(
      tipo === 'server'
        ? t('settings.machines.thisServer')
        : tipo === 'docker'
          ? t('settings.machines.container')
          : '',
    )
  }

  return (
    <>
      <TopoAjustes titulo={t('settings.machines.title')} texto={t('settings.machines.hint')}>
        {pode && (
          <Menu
            rotulo={t('settings.machines.addOne')}
            classeBase="botao botao-principal botao-p"
            gatilho={
              <>
                {t('settings.machines.addOne')}
                <Icone nome="baixo" tamanho={14} />
              </>
            }
            itens={TIPOS.filter((tp) => !tp.emBreve).map((tp) => ({
              rotulo: tp.titulo,
              icone: tp.icone,
              faz: () => escolheTipo(tp.tipo),
            }))}
          />
        )}
      </TopoAjustes>

      {comando && (
        <section className="cartao aviso-comando">
          <strong>{t('settings.machines.run.title')}</strong>
          <p className="discreto">
            {t('settings.machines.run.before')}
            <code>--tela</code>
            {t('settings.machines.run.mid')}
            <code>--servico</code>
            {t('settings.machines.run.after')}
          </p>
          <Comando comando={comando.comando} />
          <Botao pequeno tipo="fantasma" onClick={() => setComando(null)}>
            {t('settings.machines.done')}
          </Botao>
        </section>
      )}

      {painel.maquinas.length > 0 && (
        <section className="grupo-ajustes">
          <h3>{t('settings.machines.agents.title')}</h3>
          <div className="lista-ajustes">
            <div className="linha-ajuste">
              <div className="item-textos">
                <span className="item-nome">{t('settings.machines.agents.default')}</span>
                <span className="item-sub">{t('settings.machines.agents.hint')}</span>
              </div>
              <Escolha
                rotulo={t('settings.machines.agents.title')}
                desativado={!painel.permissoes.includes('maquinas.gerenciar')}
                valor={painel.workspace.ajustes.maquinaPadraoId ?? 'nenhuma'}
                opcoes={[
                  ...painel.maquinas.map((x) => ({
                    valor: x.id,
                    rotulo: x.nome,
                    sub: x.estado === 'connected' ? t('settings.machines.on') : t('settings.machines.off'),
                  })),
                  {
                    valor: 'nenhuma',
                    rotulo: t('settings.machines.none'),
                    sub: t('settings.machines.none.hint'),
                  },
                ]}
                muda={async (v) => {
                  setErroPadrao('')
                  try {
                    await api.ajusta(ws, { ajustes: { maquinaPadraoId: v === 'nenhuma' ? null : v } })
                    await recarrega()
                  } catch (x) {
                    setErroPadrao((x as Error).message)
                  }
                }}
              />
            </div>
            {erroPadrao && (
              <p className="erro-texto" role="alert">
                {erroPadrao}
              </p>
            )}
          </div>
        </section>
      )}

      <section className="grupo-ajustes">
        <h3>{t('settings.machines.team')}</h3>
        {painel.maquinas.length === 0 ? (
          <p className="discreto margem-baixo">{t('settings.machines.empty')}</p>
        ) : (
          <div className="lista-ajustes">
            {painel.maquinas.map((m) => {
              const usam = painel.agentes.filter((a) => maquinaDoAgente(a, painel.workspace) === m.id)
              return (
                <div key={m.id} className={`linha-ajuste maquina-linha ${aberta === m.id ? 'aberta' : ''}`}>
                  <span className="maquina-icone">
                    <Icone
                      nome={
                        m.tipo === 'docker'
                          ? 'pilha'
                          : m.tipo === 'connected'
                            ? 'tomada'
                            : m.tipo === 'cloud'
                              ? 'ia'
                              : 'computador'
                      }
                      tamanho={18}
                    />
                  </span>
                  <div className="item-textos">
                    <span className="item-nome">
                      {m.nome} <span className="discreto pequeno">· {NOME_TIPO[m.tipo]}</span>
                    </span>
                    <span className="item-sub">
                      <EstadoMaquina m={m} />
                      {m.nuvem && (
                        <>
                          {' '}
                          · {m.nuvem.provedor === 'digitalocean' ? 'DigitalOcean' : 'Hetzner'} ·{' '}
                          {m.nuvem.regiao}
                          {m.nuvem.ip ? ` · ${m.nuvem.ip}` : ''}
                        </>
                      )}
                      {m.sistema && (
                        <>
                          {' '}
                          · {m.sistema.host} · {m.sistema.cpus} CPUs ·{' '}
                          {Math.round(m.sistema.memoriaMb / 1024)} GB
                          {m.sistema.tela ? t('settings.machines.screen') : t('settings.machines.noScreen')}
                          {m.sistema.navegador ? t('settings.machines.browser') : ''}
                        </>
                      )}
                    </span>
                    {usam.length > 0 && (
                      <span className="maquina-agentes">
                        {usam.map((a) => (
                          <span key={a.id} title={a.nome}>
                            <Broto
                              cor={a.cor}
                              agenteId={a.id}
                              estado={a.estado}
                              expressao={a.expressao}
                              tamanho={20}
                            />
                          </span>
                        ))}
                      </span>
                    )}
                  </div>
                  {pode && (
                    <span className="linha">
                      {m.tipo === 'connected' && m.estado !== 'connected' && (
                        <Botao
                          pequeno
                          tipo="fantasma"
                          onClick={async () => {
                            const r = await api.novoTokenMaquina(ws, m.id)
                            setComando({ maquinaId: m.id, comando: r.comando })
                          }}
                        >
                          {t('settings.machines.newCommand')}
                        </Botao>
                      )}
                    </span>
                  )}
                  <button
                    type="button"
                    className="botao-icone"
                    aria-label={t('settings.machines.detailsOf', { nome: m.nome })}
                    aria-expanded={aberta === m.id}
                    title={t('settings.machines.detailsHint')}
                    onClick={() => setAberta(aberta === m.id ? null : m.id)}
                  >
                    <Icone nome={aberta === m.id ? 'cima' : 'baixo'} tamanho={15} />
                  </button>
                  {aberta === m.id && <DetalheMaquina maquina={m} pode={pode} />}
                </div>
              )
            })}
          </div>
        )}
      </section>

      {pode && (
        <section className="grupo-ajustes">
          <h3>{t('settings.machines.add')}</h3>
          <div className="tipos-maquina">
            {TIPOS.map((tp) => (
              <button
                key={tp.tipo}
                type="button"
                className={`tipo-maquina ${nova === tp.tipo ? 'sel' : ''}`}
                disabled={tp.emBreve}
                onClick={() => escolheTipo(tp.tipo)}
              >
                <span className="maquina-icone">
                  <Icone nome={tp.icone} tamanho={18} />
                </span>
                <strong>
                  {tp.titulo}{' '}
                  {tp.emBreve && <span className="selo-breve">{t('settings.machines.soon')}</span>}
                </strong>
                <span className="discreto pequeno">{tp.texto}</span>
              </button>
            ))}
          </div>
          {nova && nova !== 'cloud' && (
            <form className="linha nova-maquina" onSubmit={cria}>
              <input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder={
                  nova === 'connected'
                    ? t('settings.machines.nameHint.connected')
                    : t('settings.machines.name')
                }
                aria-label={t('settings.machines.nameLabel')}
                maxLength={60}
              />
              <Botao tipo="principal" type="submit" disabled={ocupado}>
                {nova === 'connected' ? t('settings.machines.generate') : t('settings.machines.connect')}
              </Botao>
            </form>
          )}
          {nova === 'cloud' && <NovaNaNuvem ws={ws} pronto={() => setNova(null)} />}
          {erro && <p className="erro-texto">{erro}</p>}
        </section>
      )}
    </>
  )
}
