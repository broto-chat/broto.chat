import {
  type ArquivoDoProjeto,
  caminhoDoClaudeCode,
  type ItemDoPlano,
  lePacote,
  ORDEM_DOS_TIPOS,
  PROVEDORES,
  type Provedor,
  pacoteDoClaudeCode,
  ROTULO_MOTIVO,
  resumoDosAcessos,
  type TipoDoItem,
} from '@broto/tipos'
import { descreve } from '@broto/tipos/cron'
import { type DragEvent, useMemo, useState } from 'react'
import { api, type PreviaTime } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { recarrega, useEstado } from '../../cliente/store'
import { nomeDoModelo } from '../../comum/Modelo'
import { useCarrega } from '../../ganchos/carga'
import { Botao, Etiqueta, type Papel, quando } from '../../primitivas/base'
import { Escolha } from '../../primitivas/Escolha'
import { Icone } from '../../primitivas/Icone'
import { TopoAjustes } from './TopoAjustes'

function nomeDaOrigem(o: { app: string; nome: string }) {
  if (o.app === 'broto') return `broto.chat${o.nome ? ` (${o.nome})` : ''}`
  if (o.app === 'agenteschat') return `agentes.chat${o.nome ? ` (${o.nome})` : ''}`
  if (o.app === 'claude-code') return `Claude Code${o.nome ? ` (${o.nome})` : ''}`
  return o.nome || o.app
}

const TITULO_TIPO: Record<TipoDoItem, string> = {
  agente: 'Agentes',
  habilidade: 'Habilidades',
  canal: 'Canais',
  rotina: 'Rotinas',
  memoria: 'Memórias',
}

const ACAO: Record<ItemDoPlano['acao'], { texto: string; papel: Papel }> = {
  criar: { texto: 'Novo', papel: 'pronto' },
  atualizar: { texto: 'Atualiza', papel: 'agendado' },
  igual: { texto: 'Já está aqui', papel: 'neutro' },
  pular: { texto: 'Não vem', papel: 'atencao' },
}

function notas(i: ItemDoPlano) {
  const n: string[] = []
  if (i.motivo && i.acao === 'pular') n.push(ROTULO_MOTIVO[i.motivo])
  if (i.renomeado) n.push(`chega como ${i.renomeado}, porque já há um com esse nome`)
  if (i.adotado) n.push('o canal já existe aqui: os agentes só entram nele')
  if (i.tipo === 'rotina' && i.desligada && i.acao === 'criar') n.push('chega desligada')
  if (i.segredoOculto) n.push('algo parecido com senha ou chave chega como [oculto]')
  if (i.cortado?.length) n.push(`cortado para caber: ${i.cortado.join(', ')}`)
  return n.join(' · ')
}

const chave = (i: Pick<ItemDoPlano, 'tipo' | 'chave'>) => `${i.tipo}:${i.chave}`

export function TimeSecao() {
  const ws = useEstado((e) => e.ws) as string
  const [arquivo, setArquivo] = useState<unknown>(null)
  const [nomeArquivo, setNomeArquivo] = useState('')
  const [previa, setPrevia] = useState<PreviaTime | null>(null)
  const [fora, setFora] = useState<Set<string>>(new Set())
  const [cerebro, setCerebro] = useState('')
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [arrastando, setArrastando] = useState(false)
  const [feito, setFeito] = useState<{ itens: ItemDoPlano[] } | null>(null)
  const [pacotes, setPacotes] = useState<{ app: string; ref: string; tipo: string; n: number; em: number }[]>(
    [],
  )

  useCarrega(() => {
    if (!ws) return
    api
      .timesImportados(ws)
      .then((r) => setPacotes(r.pacotes))
      .catch(() => setPacotes([]))
  }, [ws])

  const carrega = async (obter: () => Promise<{ json: unknown; nome: string }>) => {
    setErro('')
    setAviso('')
    setFeito(null)
    setPrevia(null)
    setOcupado(true)
    try {
      const { json, nome } = await obter()
      const lido = lePacote(json)
      if (!lido.ok) throw new Error(lido.erro)
      const p = await api.previaTime(ws, json)
      setArquivo(json)
      setNomeArquivo(nome)
      setPrevia(p)
      setFora(new Set())
      setCerebro(`${p.cerebro.provedor}|${p.cerebro.modelo}`)
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  const le = (f: File) =>
    carrega(async () => {
      try {
        return { json: JSON.parse(await f.text()), nome: f.name }
      } catch {
        throw new Error('Esse arquivo não é um .json.')
      }
    })

  const lePasta = (lista: FileList) =>
    carrega(async () => {
      const todos = Array.from(lista)
      const raiz = todos[0]?.webkitRelativePath.split('/')[0] ?? 'projeto'
      const arquivos: ArquivoDoProjeto[] = []
      for (const f of todos) {
        const caminho = f.webkitRelativePath.split('/').slice(1).join('/')
        if (!caminhoDoClaudeCode(caminho) || f.size > 200_000) continue
        arquivos.push({ caminho, conteudo: await f.text() })
      }
      const pacote = pacoteDoClaudeCode(arquivos, { ref: raiz, nome: raiz })
      if (!pacote.agentes.length && !pacote.habilidades.length)
        throw new Error('Nenhum agente ou habilidade do Claude Code nessa pasta (procurei em .claude/).')
      return { json: pacote, nome: raiz }
    })

  const [link, setLink] = useState('')
  const leLink = () =>
    carrega(async () => {
      const r = await api.claudeCodeDoGithub(ws, link)
      if (r.cota)
        setAviso(
          `O GitHub limitou as consultas depois de ${r.lidos} ${r.lidos === 1 ? 'arquivo lido' : 'arquivos lidos'}. A prévia traz só esses. Tente de novo daqui a pouco para ler o resto.`,
        )
      const nome = r.pacote.origem.ref
      return { json: r.pacote, nome: r.comAppDoGithub ? `${nome} (lido com o app do GitHub do time)` : nome }
    })

  const solta = (e: DragEvent) => {
    e.preventDefault()
    setArrastando(false)
    const f = e.dataTransfer.files[0]
    if (f) le(f)
  }

  const grupos = useMemo(() => {
    if (!previa) return []
    const agentesFora = new Set([...fora].filter((k) => k.startsWith('agente:')).map((k) => k.slice(7)))
    const canaisFora = new Set([...fora].filter((k) => k.startsWith('canal:')).map((k) => k.slice(6)))
    const rotina = new Map(previa.pacote.rotinas.map((r) => [r.chave, r]))
    const memoria = new Map(previa.pacote.memorias.map((m) => [m.chave, m]))
    const depende = (i: ItemDoPlano) => {
      if (i.tipo === 'rotina') {
        const r = rotina.get(i.chave)
        if (r && agentesFora.has(r.agente)) return 'o agente dela não vem'
        if (r?.canal && canaisFora.has(r.canal)) return 'o canal dela não vem'
      }
      if (i.tipo === 'memoria') {
        const m = memoria.get(i.chave)
        if (m?.agente && agentesFora.has(m.agente)) return 'o agente dela não vem'
      }
      return ''
    }
    return ORDEM_DOS_TIPOS.map((tipo) => ({
      tipo,
      itens: previa.itens.filter((i) => i.tipo === tipo).map((i) => ({ i, depende: depende(i) })),
    })).filter((g) => g.itens.length)
  }, [previa, fora])

  const detalhe = (i: ItemDoPlano) => {
    if (!previa) return ''
    const p = previa.pacote
    if (i.tipo === 'agente') {
      const a = p.agentes.find((x) => x.chave === i.chave)
      return [
        a?.funcao,
        a?.principal ? 'coordenava o time lá' : '',
        resumoDosAcessos(a?.acessos),
        a?.modelo ?? '',
      ]
        .filter(Boolean)
        .join(' · ')
    }
    if (i.tipo === 'rotina') {
      const r = p.rotinas.find((x) => x.chave === i.chave)
      if (!r) return ''
      const canal = r.canal ? p.canais.find((c) => c.chave === r.canal)?.nome : null
      const quando =
        r.quando === 'webhook' ? 'por webhook' : r.quando === 'uma vez' ? 'uma vez' : descreve(r.quando)
      const dono = p.agentes.find((a) => a.chave === r.agente)?.nome
      return [dono, quando, canal ? `em #${canal}` : 'na conversa direta'].filter(Boolean).join(' · ')
    }
    if (i.tipo === 'canal') {
      const c = p.canais.find((x) => x.chave === i.chave)
      return c ? `${c.agentes.length} ${c.agentes.length === 1 ? 'agente' : 'agentes'}` : ''
    }
    if (i.tipo === 'memoria') {
      const m = p.memorias.find((x) => x.chave === i.chave)
      return m?.agente
        ? `de ${p.agentes.find((a) => a.chave === m.agente)?.nome ?? 'um agente'}`
        : 'vai para o cérebro do time'
    }
    return ''
  }

  const vem = (i: ItemDoPlano, depende: string) =>
    i.acao !== 'pular' && i.acao !== 'igual' && !fora.has(chave(i)) && !depende
  const total = grupos.flatMap((g) => g.itens).filter(({ i, depende }) => vem(i, depende)).length

  const alterna = (i: ItemDoPlano) =>
    setFora((f) => {
      const n = new Set(f)
      if (n.has(chave(i))) n.delete(chave(i))
      else n.add(chave(i))
      return n
    })
  const alternaGrupo = (tipo: TipoDoItem, marcar: boolean) =>
    setFora((f) => {
      const n = new Set(f)
      for (const i of previa?.itens ?? [])
        if (i.tipo === tipo && i.acao !== 'pular' && i.acao !== 'igual') {
          if (marcar) n.delete(chave(i))
          else n.add(chave(i))
        }
      return n
    })

  const importa = async () => {
    if (!previa) return
    setErro('')
    setOcupado(true)
    try {
      const [provedor, modelo] = cerebro.split('|') as [Provedor, string]
      const escolha = previa.itens.filter((i) => !fora.has(chave(i))).map(chave)
      const r = await api.importaTime(ws, arquivo, escolha, { provedor, modelo })
      setFeito(r)
      setPrevia(null)
      recarrega()
      api
        .timesImportados(ws)
        .then((x) => setPacotes(x.pacotes))
        .catch(() => {})
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  const opcoesCerebro = PROVEDORES.flatMap((p) =>
    p.modelos.map((m) => ({ valor: `${p.id}|${m}`, rotulo: `${nomeDoModelo(p.id, m)} · ${p.nome}` })),
  )
  const quantos = (itens: ItemDoPlano[], acao: ItemDoPlano['acao']) =>
    itens.filter((i) => i.acao === acao).length

  return (
    <section className="grupo-ajustes time-secao">
      <TopoAjustes
        titulo="Importar e exportar"
        texto="Traga os agentes que você já tem em outro app, com as instruções, habilidades, canais, rotinas e memórias. Ou leve o time daqui num arquivo aberto."
      />

      <h3>Trazer de outro app</h3>
      {!previa && (
        <>
          <ol className="time-passos discreto">
            <li>No agentes.chat, exporte o workspace (Configurações, exportar). Sai um arquivo .json.</li>
            <li>Solte o arquivo aqui. Também vale um time exportado de outro workspace do broto.chat.</li>
            <li>Confira a prévia: nada é criado antes de você importar.</li>
          </ol>
          <label
            className={`time-soltar ${arrastando ? 'arrastando' : ''}`}
            onDragOver={(e) => {
              e.preventDefault()
              setArrastando(true)
            }}
            onDragLeave={() => setArrastando(false)}
            onDrop={solta}
          >
            <Icone nome="download" tamanho={22} />
            <span className="item-nome">{ocupado ? 'Lendo o arquivo…' : 'Solte o arquivo do time aqui'}</span>
            <span className="item-sub">ou clique para escolher (.json)</span>
            <input
              type="file"
              accept="application/json,.json"
              className="time-arquivo"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) le(f)
                e.target.value = ''
              }}
            />
          </label>

          <h3>Trazer do Claude Code</h3>
          <p className="discreto">
            Subagentes viram agentes; skills, comandos de barra e o CLAUDE.md viram habilidades e memória do
            time. O resto do projeto não é lido. Repositório privado entra pelo app do GitHub ligado ao time.
          </p>
          <form
            className="linha"
            onSubmit={(e) => {
              e.preventDefault()
              leLink()
            }}
          >
            <input
              className="espaco"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="github.com/dono/repo"
              aria-label="Link do repositório no GitHub"
              required
            />
            <Botao tipo="secundario" pequeno icone="busca" type="submit" disabled={ocupado || !link.trim()}>
              Ler do GitHub
            </Botao>
            <label className="botao botao-fantasma botao-p time-pasta">
              <Icone nome="pasta" tamanho={14} /> Escolher a pasta do projeto
              <input
                type="file"
                className="time-arquivo"
                {...{ webkitdirectory: '', directory: '' }}
                multiple
                onChange={(e) => {
                  if (e.target.files?.length) lePasta(e.target.files)
                  e.target.value = ''
                }}
              />
            </label>
          </form>
          {erro && (
            <p className="erro-texto" role="alert">
              {erro}
            </p>
          )}
        </>
      )}

      {aviso && (
        <p className="discreto" role="status">
          {aviso}
        </p>
      )}

      {erro && previa && (
        <p className="erro-texto" role="alert">
          {erro}
        </p>
      )}

      {previa && (
        <div className="time-previa" aria-live="polite">
          <div className="time-cabeca">
            <div className="item-textos">
              <span className="item-nome">De {nomeDaOrigem(previa.origem)}</span>
              <span className="item-sub">
                {nomeArquivo} · {quantos(previa.itens, 'criar')} novos, {quantos(previa.itens, 'atualizar')}{' '}
                para atualizar, {quantos(previa.itens, 'igual')} já aqui
              </span>
            </div>
            <Botao tipo="secundario" pequeno onClick={() => setPrevia(null)}>
              Outro arquivo
            </Botao>
          </div>

          <div className="linha-ajuste">
            <div className="item-textos">
              <span className="item-nome">Cérebro dos agentes novos</span>
              <span className="item-sub">
                O modelo de lá não vem. Dá para trocar depois, agente por agente.
              </span>
            </div>
            <Escolha
              rotulo="Cérebro dos agentes novos"
              valor={cerebro}
              muda={setCerebro}
              opcoes={opcoesCerebro}
            />
          </div>

          {grupos.map((g) => {
            const marcaveis = g.itens.filter(({ i }) => i.acao !== 'pular' && i.acao !== 'igual')
            const todos = marcaveis.every(({ i }) => !fora.has(chave(i)))
            return (
              <div key={g.tipo} className="time-grupo">
                <div className="time-grupo-topo">
                  <h4>
                    {TITULO_TIPO[g.tipo]} <span className="discreto">{g.itens.length}</span>
                  </h4>
                  {marcaveis.length > 1 && (
                    <button
                      type="button"
                      className="link-botao pequeno"
                      onClick={() => alternaGrupo(g.tipo, !todos)}
                    >
                      {todos ? 'Desmarcar todos' : 'Marcar todos'}
                    </button>
                  )}
                </div>
                <ul className="lista-ajustes">
                  {g.itens.map(({ i, depende }) => {
                    const marcavel = i.acao !== 'pular' && i.acao !== 'igual'
                    const marcado = marcavel && !fora.has(chave(i)) && !depende
                    const acao = depende ? ACAO.pular : ACAO[i.acao]
                    const nota = [detalhe(i), depende || notas(i)].filter(Boolean).join(' · ')
                    return (
                      <li key={chave(i)} className={`linha-ajuste time-item ${marcado ? '' : 'apagado'}`}>
                        <button
                          type="button"
                          aria-pressed={marcado}
                          aria-label={`Trazer ${i.rotulo}`}
                          disabled={!marcavel || Boolean(depende)}
                          className={`time-marca ${marcado ? 'marcada' : ''}`}
                          onClick={() => alterna(i)}
                        >
                          {marcado && <Icone nome="ok" tamanho={12} />}
                        </button>
                        <div className="item-textos">
                          <span className="item-nome">{i.renomeado ?? i.rotulo}</span>
                          {nota && <span className="item-sub">{nota}</span>}
                        </div>
                        <Etiqueta papel={acao.papel}>{acao.texto}</Etiqueta>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}

          {previa.deFora.length > 0 && (
            <div className="time-grupo">
              <h4>
                Fica para você configurar aqui <span className="discreto">{previa.deFora.length}</span>
              </h4>
              <ul className="lista-ajustes">
                {previa.deFora.map((d) => (
                  <li key={`${d.tipo}:${d.rotulo}`} className="linha-ajuste">
                    <div className="item-textos">
                      <span className="item-nome">{d.rotulo}</span>
                      <span className="item-sub">{d.motivo}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="discreto pequeno">
            Senhas, chaves, contas conectadas, máquinas e conversas não vêm no arquivo. Rotinas chegam
            desligadas: ligue as que quiser em cada agente.
          </p>
          <div className="time-acoes">
            <Botao tipo="principal" onClick={importa} disabled={ocupado || total === 0}>
              {ocupado ? 'Importando…' : `Importar ${total} ${total === 1 ? 'item' : 'itens'}`}
            </Botao>
            <Botao tipo="secundario" onClick={() => setPrevia(null)}>
              Cancelar
            </Botao>
          </div>
        </div>
      )}

      {feito && (
        <div className="time-feito" role="status">
          <Icone nome="ok" tamanho={18} />
          <div className="item-textos">
            <span className="item-nome">
              Pronto: {quantos(feito.itens, 'criar')} criados e {quantos(feito.itens, 'atualizar')}{' '}
              atualizados.
            </span>
            {feito.itens.some((i) => i.motivo === 'falhou') && (
              <span className="item-sub">
                Não deu para trazer:{' '}
                {feito.itens
                  .filter((i) => i.motivo === 'falhou')
                  .map((i) => i.rotulo)
                  .join(', ')}
                . Importar de novo tenta só o que faltou.
              </span>
            )}
          </div>
          <Botao tipo="secundario" pequeno onClick={() => vai(`/w/${ws}/equipe`)}>
            Ver a equipe
          </Botao>
        </div>
      )}

      {pacotes.length > 0 && (
        <div className="time-grupo">
          <h4>Já trazidos para cá</h4>
          <ul className="lista-ajustes">
            {[...new Set(pacotes.map((p) => `${p.app}|${p.ref}`))].map((k) => {
              const doPacote = pacotes.filter((p) => `${p.app}|${p.ref}` === k)
              const n = (t: string) => doPacote.find((p) => p.tipo === t)?.n ?? 0
              const app = doPacote[0]?.app ?? ''
              return (
                <li key={k} className="linha-ajuste">
                  <div className="item-textos">
                    <span className="item-nome">{nomeDaOrigem({ app, nome: '' })}</span>
                    <span className="item-sub">
                      {n('agente')} agentes, {n('canal')} canais, {n('rotina')} rotinas, {n('habilidade')}{' '}
                      habilidades · {quando(Math.max(...doPacote.map((p) => p.em)))}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <h3>Levar o time</h3>
      <div className="lista-ajustes">
        <div className="linha-ajuste">
          <div className="item-textos">
            <span className="item-nome">Baixar o time num arquivo aberto</span>
            <span className="item-sub">
              Agentes, habilidades, canais com seus agentes, rotinas e memórias, num .json que outro workspace
              importa aqui mesmo. Não leva senhas, chaves, contas, máquinas nem conversas.
            </span>
          </div>
          <a className="botao botao-secundario botao-p" href={api.urlExportarTime(ws)} download>
            <Icone nome="download" tamanho={14} /> Baixar
          </a>
        </div>
      </div>
    </section>
  )
}
