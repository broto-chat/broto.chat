import type { ComputerState, Machine } from '@broto/types'
import { type ReactNode, useState } from 'react'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { Botao, quando } from '../../primitivas/base'
import { Icone, type NomeIcone } from '../../primitivas/Icone'
import { ponteDoApp } from './Computador'
import { ParearCelularSecao } from './ParearCelularSecao'
import { useAtualizacaoServidor } from './servidor/Atualizacao'
import { InstalacaoGuiada } from './servidor/InstalacaoGuiada'
import { SaudeDoServidor } from './servidor/SaudeDoServidor'

const ALCANCE: Record<ComputerState['alcance']['tipo'], Chave> = {
  local: 'settings.where.reach.local',
  tailscale: 'settings.where.reach.tailscale',
  funnel: 'settings.where.reach.funnel',
  endereco: 'settings.where.reach.address',
}

function Bloco({
  icone,
  titulo,
  texto,
  detalhe,
  children,
}: {
  icone: NomeIcone
  titulo: string
  texto: string
  detalhe?: { rotulo: string; vai: () => void }
  children?: ReactNode
}) {
  return (
    <section className="bloco-onde">
      <header>
        <span className="bloco-onde-icone" aria-hidden="true">
          <Icone nome={icone} tamanho={18} />
        </span>
        <span className="bloco-onde-texto">
          <strong>{titulo}</strong>
          <span className="discreto">{texto}</span>
        </span>
        {detalhe && (
          <Botao pequeno onClick={detalhe.vai}>
            {detalhe.rotulo}
          </Botao>
        )}
      </header>
      {children}
    </section>
  )
}

export function OndeRoda() {
  const { t, plural } = useT()
  const painel = useEstado((e) => e.painel)
  const servidor = useAtualizacaoServidor().estado
  const pc = ponteDoApp()
  const [computador, setComputador] = useState<ComputerState | null>(null)
  useCarrega(() => {
    if (!pc) return
    pc.estado().then(setComputador, () => setComputador(null))
  }, [pc])
  if (!painel) return null
  const ws = painel.workspace.id
  const ir = (c: string) => vai(`/w/${ws}/ajustes/${c}`)
  const dono = !!servidor && servidor.modo !== 'nenhum'
  const local = computador?.modo === 'local'
  const maquinas: Machine[] = painel.maquinas
  const ligadas = maquinas.filter((m) => m.estado === 'connected').length
  const comErro = maquinas.filter((m) => m.estado === 'error')

  return (
    <>
      <header className="ajustes-topo">
        <h2>{t('settings.where.title')}</h2>
        <p className="discreto">{t('settings.where.hint')}</p>
      </header>

      <div className="lista-onde">
        <Bloco
          icone="chip"
          titulo={t('settings.where.server.title')}
          texto={
            dono
              ? t(
                  servidor?.modo === 'docker' ? 'settings.where.server.docker' : 'settings.where.server.vps',
                  {
                    versao: servidor?.atual ?? '',
                  },
                )
              : local
                ? t('settings.where.server.local')
                : t('settings.where.server.remote', { host: location.host })
          }
          detalhe={
            dono ? { rotulo: t('settings.where.server.detail'), vai: () => ir('servidor') } : undefined
          }
        >
          {dono && <SaudeDoServidor />}
        </Bloco>

        {pc && computador && (
          <Bloco
            icone="computador"
            titulo={t('settings.where.computer.title')}
            texto={
              computador.modo === 'local'
                ? t('settings.where.computer.local', {
                    alcance: t(ALCANCE[computador.alcance.tipo]),
                    copia: computador.copias.ultima
                      ? t('settings.where.computer.lastBackup', { quando: quando(computador.copias.ultima) })
                      : t('settings.where.computer.noBackup'),
                  })
                : t('settings.where.computer.remote')
            }
            detalhe={{ rotulo: t('settings.where.computer.detail'), vai: () => ir('computador') }}
          />
        )}

        <Bloco
          icone="computador"
          titulo={t('settings.where.machines.title')}
          texto={
            !maquinas.length
              ? t('settings.where.machines.none')
              : plural('settings.where.machines.on', maquinas.length, {
                  ligadas,
                  problemas: comErro.length
                    ? t('settings.where.machines.problems', { n: comErro.length })
                    : '',
                })
          }
          detalhe={{
            rotulo: maquinas.length ? t('settings.where.machines.see') : t('settings.where.machines.add'),
            vai: () => ir('maquinas'),
          }}
        >
          {comErro.length > 0 && (
            <ul className="onde-problemas">
              {comErro.slice(0, 3).map((m) => (
                <li key={m.id}>
                  <strong>{m.nome}</strong>{' '}
                  <span className="discreto">{m.erro ?? t('settings.where.machines.error')}</span>
                </li>
              ))}
            </ul>
          )}
        </Bloco>

        <Bloco
          icone="usuario"
          titulo={t('settings.where.phone.title')}
          texto={t('settings.where.phone.hint')}
        >
          <ParearCelularSecao semTitulo />
        </Bloco>

        {!dono && (
          <details className="bloco-onde instalar-onde">
            <summary>
              <span className="bloco-onde-icone" aria-hidden="true">
                <Icone nome="download" tamanho={18} />
              </span>
              <span className="bloco-onde-texto">
                <strong>{t('settings.where.install.title')}</strong>
                <span className="discreto">{t('settings.where.install.hint')}</span>
              </span>
            </summary>
            <InstalacaoGuiada />
          </details>
        )}
      </div>
    </>
  )
}
