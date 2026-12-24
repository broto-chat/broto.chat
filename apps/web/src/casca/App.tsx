import { useState } from 'react'
import { api } from '../cliente/api'
import { go, matches, usePath } from '../cliente/route'
import { change, useEstado } from '../cliente/store'
import { useT } from '../comum/i18n'
import { useCarrega } from '../ganchos/carga'
import { useWorkspaceDaRota } from '../ganchos/workspace'
import { Avisos } from '../primitivas/Avisos'
import { ChapeuDoAgente } from '../primitivas/Broto'
import { Dicas } from '../primitivas/Dicas'
import { Casca } from './Casca'
import { buscaConvite, type ConviteDaRota, conviteAberto } from './conviteDaRota'
import { Entrar } from './Entrar'
import { ErroConexao } from './ErroConexao'
import { ParearCelular } from './ParearCelular'
import { RedefinirSenha } from './RedefinirSenha'

const useChapeuDoStore = (agenteId: string | undefined) =>
  useEstado((e) => (agenteId ? e.painel?.agentes.find((a) => a.id === agenteId)?.chapeu : undefined))

export function App() {
  return (
    <ChapeuDoAgente.Provider value={useChapeuDoStore}>
      <Dicas />
      <Conteudo />
      <Avisos />
    </ChapeuDoAgente.Provider>
  )
}

function Conteudo() {
  const { t } = useT()
  const caminho = usePath()
  const conta = useEstado((e) => e.conta)
  const painel = useEstado((e) => e.painel)
  const [erro, setErro] = useState(false)
  const [tentativa, setTentativa] = useState(0)
  const [tentando, setTentando] = useState(false)
  const token = matches('/convite/:token', caminho)?.token ?? null
  const [convite, setConvite] = useState<ConviteDaRota>(null)
  const [tentativaConvite, setTentativaConvite] = useState(0)
  const conviteSemConexao = token !== null && convite === 'semConexao'
  useCarrega(
    async (vivo) => {
      if (!token) return
      const c = await buscaConvite(token)
      if (vivo()) setConvite(c)
    },
    [token, tentativaConvite],
  )

  useCarrega(
    () =>
      api
        .conta()
        .then((c) => {
          setErro(false)
          change(() => ({ conta: c }))
        })
        .catch(() => setErro(true))
        .finally(() => setTentando(false)),
    [tentativa],
  )

  const ws = matches('/w/:ws', caminho.split('/').slice(0, 3).join('/'))?.ws ?? null

  useWorkspaceDaRota(conta, ws, token, conviteAberto(convite))

  if (caminho === '/redefinir-senha') return <RedefinirSenha />
  if (caminho === '/parear') return <ParearCelular />
  const tentarDeNovo = () => {
    if (erro) {
      setTentando(true)
      setTentativa((n) => n + 1)
    }
    if (conviteSemConexao) {
      setConvite(null)
      setTentativaConvite((n) => n + 1)
    }
  }
  if (erro || conviteSemConexao) return <ErroConexao aoTentar={tentarDeNovo} tentando={tentando} />
  if (!conta)
    return (
      <main className="tela-cheia" aria-busy="true">
        <broto-pet state="conectando" size={96} />
      </main>
    )
  if (token && convite === 'invalido')
    return (
      <main className="tela-cheia">
        <p>{t('shell.app.inviteUsed')}</p>
        <button type="button" className="link-botao" onClick={() => go('/', true)}>
          {t('shell.app.goHome')}
        </button>
      </main>
    )
  if (!conta.pessoa)
    return token && !convite ? (
      <main className="tela-cheia" aria-busy="true">
        <broto-pet state="conectando" size={96} />
      </main>
    ) : (
      <Entrar primeiroAcesso={Boolean(conta.primeiroAcesso)} convite={conviteAberto(convite)} />
    )
  if (!painel)
    return (
      <main className="tela-cheia" aria-busy="true">
        <broto-pet state="conectando" size={96} />
      </main>
    )
  return <Casca caminho={caminho} />
}
