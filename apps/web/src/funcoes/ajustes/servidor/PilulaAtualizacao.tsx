import type { EstadoComputador } from '@broto/tipos'
import { useCallback, useState } from 'react'
import { vai } from '../../../cliente/rota'
import { useEstado } from '../../../cliente/store'
import { useT } from '../../../comum/i18n'
import { useMudancasDoComputador } from '../../../ganchos/ponte'
import { Icone } from '../../../primitivas/Icone'
import { ponteDoApp } from '../Computador'
import { useAtualizacaoServidor } from './Atualizacao'
import { faixaDe, porcentoDe } from './atualizacaoTexto'

const CHAVE_DEPOIS = 'broto-atualizacao-depois'
const leDepois = () => {
  try {
    return localStorage.getItem(CHAVE_DEPOIS)
  } catch {
    return null
  }
}

function useAtualizacaoDoApp() {
  const pc = ponteDoApp()
  const [e, setE] = useState<EstadoComputador | null>(null)
  const recarrega = useCallback(() => {
    pc?.estado()
      .then(setE)
      .catch(() => {})
  }, [pc])
  useMudancasDoComputador(pc, recarrega)
  return {
    pc,
    disponivel: e?.atualizacao.disponivel ?? null,
    baixando: e?.atualizacao.baixando ?? null,
  }
}

export function Porcentagem({ valor }: { valor: number }) {
  const texto = `${valor}%`
  return (
    <span className="porcentagem">
      <span className="so-leitor">{texto}</span>
      {[...texto].map((c, i) => (
        <span key={`${i}-${c}`} className="porcentagem-digito" aria-hidden="true">
          {c}
        </span>
      ))}
    </span>
  )
}

export function PilulaAtualizacao() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws)
  const servidor = useAtualizacaoServidor()
  const app = useAtualizacaoDoApp()
  const [depois, setDepois] = useState(leDepois)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const f = faixaDe(app.pc ? { disponivel: app.disponivel } : null, servidor.estado, depois)
  const baixando = f?.de === 'app' ? app.baixando : null
  if (!f && !baixando) return null
  const versao = baixando?.versao ?? f?.versao ?? ''
  const adia = () => {
    try {
      localStorage.setItem(CHAVE_DEPOIS, versao)
    } catch {}
    setDepois(versao)
  }
  const atualiza = async () => {
    setOcupado(true)
    setErro('')
    try {
      if (f?.de === 'app') {
        const r = await app.pc?.atualizaAgora()
        if (r && !r.ok) setErro(r.erro ?? t('settings.server.pill.failed'))
      } else await servidor.aplica()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  const pct = porcentoDe(baixando)
  const atualizandoServidor = f?.de === 'servidor' && f.atualizando
  const ocupada = Boolean(baixando) || atualizandoServidor || ocupado
  const texto = erro
    ? erro
    : baixando
      ? t('settings.server.pill.downloading', { versao })
      : atualizandoServidor
        ? t('settings.server.pill.updatingServer')
        : ocupado
          ? t('settings.server.pill.preparing')
          : f?.de === 'app'
            ? t('settings.server.pill.appVersion', { versao })
            : t('settings.server.pill.serverVersion', { versao })
  const comoBotao = f?.de === 'app' || (f?.de === 'servidor' && f.botao)
  return (
    <section
      className={`pilula-atualizacao${erro ? ' com-erro' : ''}${ocupada ? ' ocupada' : ''}`}
      aria-label={t('settings.server.pill.label')}
    >
      <span className="pilula-atualizacao-texto" key={texto} role="status">
        {texto}
      </span>
      {ocupada ? (
        <span className="pilula-atualizacao-botao" aria-hidden={pct === null}>
          <span className="girando pequeno" aria-hidden="true" />
          {pct !== null && <Porcentagem valor={pct} />}
        </span>
      ) : comoBotao ? (
        <button type="button" className="pilula-atualizacao-botao" onClick={atualiza}>
          <Icone nome={erro ? 'reiniciar' : 'download'} tamanho={14} />
          {erro ? t('settings.server.pill.retry') : t('settings.server.pill.update')}
        </button>
      ) : (
        <button
          type="button"
          className="pilula-atualizacao-botao"
          onClick={() => ws && vai(`/w/${ws}/ajustes/servidor`)}
        >
          {t('settings.server.pill.seeHow')}
        </button>
      )}
      {!ocupada && (
        <button
          type="button"
          className="pilula-atualizacao-depois"
          aria-label={t('settings.server.pill.later')}
          title={t('settings.server.pill.later')}
          onClick={adia}
        >
          <Icone nome="x" tamanho={12} />
        </button>
      )}
      {pct !== null && (
        <span className="pilula-atualizacao-barra" aria-hidden="true">
          <span style={{ width: `${pct}%` }} />
        </span>
      )}
    </section>
  )
}
