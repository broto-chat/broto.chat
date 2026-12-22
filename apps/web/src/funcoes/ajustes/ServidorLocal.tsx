import type { EstadoComputador } from '@broto/tipos'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { useRelataVoltaDaAtualizacao } from '../../ganchos/ponte'
import { Botao, Interruptor, quando, Segmentado } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { Linha } from '../../primitivas/Linha'
import { type Ponte, VersaoInstalada } from './Computador'
import { deveAvisar, relatoDaVolta } from './versaoDesfeita'

const ICONE_ATIVIDADE: Record<string, string> = {
  app: 'computador',
  uso: 'agente',
  servidor: 'terminal',
  copia: 'download',
  atualizacao: 'reiniciar',
  erro: 'aviso',
}

export function Atividade({ e }: { e: EstadoComputador }) {
  const painel = useEstado((s) => s.painel)
  const nome = (id?: string) => (id ? (painel?.agentes.find((a) => a.id === id)?.nome ?? 'Um agente') : '')
  if (!e.atividade.length)
    return <p className="discreto">Nada ainda. O que o app e os agentes fizerem aqui aparece nesta lista.</p>
  return (
    <ul className="atividade-pc">
      {e.atividade.map((a) => (
        <li key={`${a.em}-${a.texto}`} className={a.tipo === 'erro' ? 'erro' : ''}>
          <Icone nome={ICONE_ATIVIDADE[a.tipo] ?? 'historico'} tamanho={14} />
          <span>
            {a.agente && <strong>{nome(a.agente)} </strong>}
            {a.texto}
          </span>
          <time className="discreto pequeno">{quando(a.em)}</time>
        </li>
      ))}
    </ul>
  )
}

export function OApp({ e, pc }: { e: EstadoComputador; pc: Ponte }) {
  const [msg, setMsg] = useState('')
  const painel = useEstado((s) => s.painel)
  const wsId = painel?.workspace.id
  const desfeita = e.atualizacao.desfeita
  useRelataVoltaDaAtualizacao(Boolean(wsId && deveAvisar(desfeita)), () => {
    if (!wsId || !desfeita) return
    api
      .relataErro(wsId, relatoDaVolta(desfeita, e.plataforma))
      .then(() => pc.muda({ atualizacao: { desfeitaAvisada: true } }))
      .catch(() => {})
  }, [wsId, desfeita, e.plataforma, pc])
  const tentaDeNovo = async () => {
    if (!desfeita || !pc.tentaAtualizacaoDeNovo) return
    setMsg('Baixando…')
    const r = await pc.tentaAtualizacaoDeNovo(desfeita.de)
    setMsg(r.ok ? '' : (r.erro ?? 'Não deu para tentar de novo.'))
  }
  const procura = async () => {
    setMsg('Procurando…')
    const r = await pc.procuraAtualizacao()
    setMsg(
      r.erro
        ? `Não deu para procurar: ${r.erro}`
        : r.versao
          ? `A versão ${r.versao} está pronta.`
          : 'Você já está na versão mais nova.',
    )
  }
  const atualiza = async () => {
    setMsg('Baixando…')
    const r = await pc.atualizaAgora()
    if (!r.ok) setMsg(r.erro ?? 'não deu')
  }
  return (
    <>
      <section className="grupo-ajustes">
        <h3>Versão</h3>
        <div className="lista-ajustes">
          <VersaoInstalada e={e} />
          <Linha
            titulo="Atualizações"
            texto={
              e.atualizacao.disponivel
                ? `A versão ${e.atualizacao.disponivel} está pronta.`
                : e.atualizacao.ultimaVerificacao
                  ? `Procurou ${quando(e.atualizacao.ultimaVerificacao)}.`
                  : 'Ainda não procurou.'
            }
          >
            <span className="linha">
              {e.atualizacao.disponivel ? (
                <Botao pequeno tipo="principal" onClick={atualiza}>
                  Atualizar agora
                </Botao>
              ) : (
                <Botao pequeno onClick={procura}>
                  Procurar atualização
                </Botao>
              )}
            </span>
          </Linha>
          <Linha titulo="Atualizar sozinho de madrugada" texto="Só quando nenhum agente está trabalhando.">
            <Interruptor
              rotulo="Atualizar sozinho"
              ligado={e.atualizacao.automatica}
              muda={(v) => pc.muda({ atualizacao: { automatica: v } })}
            />
          </Linha>
          <Linha
            titulo="Canal de atualização"
            texto={
              (e.atualizacao.canal ?? 'estavel') === 'beta'
                ? 'Você recebe as versões beta antes de todo mundo. Elas podem ter erros.'
                : 'Só as versões estáveis. É o mais seguro.'
            }
          >
            <Segmentado
              rotulo="Canal de atualização"
              valor={e.atualizacao.canal ?? 'estavel'}
              opcoes={[
                { valor: 'estavel', texto: 'Estável' },
                { valor: 'beta', texto: 'Beta' },
              ]}
              muda={(v) => pc.muda({ atualizacao: { canal: v } })}
            />
          </Linha>
          {desfeita && (
            <Linha
              titulo={`A versão ${desfeita.de} não abriu direito`}
              texto={`Ela foi desfeita sozinha e você está na ${desfeita.para}. Nada seu se perdeu.`}
            >
              {pc.tentaAtualizacaoDeNovo && (
                <Botao pequeno onClick={tentaDeNovo}>
                  Tentar de novo
                </Botao>
              )}
            </Linha>
          )}
        </div>
        {msg && (
          <p className="discreto pequeno" role="status">
            {msg}
          </p>
        )}
      </section>
      <section className="grupo-ajustes">
        <h3>Onde o broto.chat roda</h3>
        <div className="lista-ajustes">
          <Linha
            titulo={
              e.modo === 'local'
                ? 'Neste computador'
                : e.modo === 'nuvem'
                  ? 'Na nuvem do broto.chat'
                  : 'Num servidor'
            }
            texto={
              e.modo === 'local'
                ? 'Trocar não apaga nada: os dados ficam aqui para quando você voltar.'
                : e.endereco
            }
          >
            <Botao pequeno onClick={() => pc.trocaModo()}>
              Trocar
            </Botao>
          </Linha>
        </div>
      </section>
    </>
  )
}
