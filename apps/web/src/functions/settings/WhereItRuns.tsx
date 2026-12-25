import type { ComputerState, Machine } from '@broto/types'
import { type ReactNode, useState } from 'react'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { useLoad } from '../../hooks/load'
import { Button, when } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { appBridge } from './Computer'
import { PairPhoneSection } from './PairPhoneSection'
import { GuidedInstallation } from './server/GuidedInstallation'
import { ServerHealth } from './server/ServerHealth'
import { useServerUpdate } from './server/Update'

const SCOPE: Record<ComputerState['alcance']['tipo'], Key> = {
  local: 'settings.where.reach.local',
  tailscale: 'settings.where.reach.tailscale',
  funnel: 'settings.where.reach.funnel',
  endereco: 'settings.where.reach.address',
}

function Block({
  icone,
  titulo,
  texto,
  detalhe,
  children,
}: {
  icone: string
  titulo: string
  texto: string
  detalhe?: { rotulo: string; vai: () => void }
  children?: ReactNode
}) {
  return (
    <section className="bloco-onde">
      <header>
        <span className="bloco-onde-icone" aria-hidden="true">
          <Icon nome={icone} tamanho={18} />
        </span>
        <span className="bloco-onde-texto">
          <strong>{titulo}</strong>
          <span className="discreto">{texto}</span>
        </span>
        {detalhe && (
          <Button pequeno onClick={detalhe.vai}>
            {detalhe.rotulo}
          </Button>
        )}
      </header>
      {children}
    </section>
  )
}

export function WhereItRuns() {
  const { t, plural } = useT()
  const panel = useAppState((e) => e.painel)
  const server = useServerUpdate().estado
  const pc = appBridge()
  const [computer, setComputer] = useState<ComputerState | null>(null)
  useLoad(() => {
    if (!pc) return
    pc.estado().then(setComputer, () => setComputer(null))
  }, [pc])
  if (!panel) return null
  const ws = panel.workspace.id
  const ir = (c: string) => go(`/w/${ws}/ajustes/${c}`)
  const owner = !!server && server.modo !== 'nenhum'
  const local = computer?.modo === 'local'
  const machines: Machine[] = panel.maquinas
  const enabled = machines.filter((m) => m.estado === 'connected').length
  const withError = machines.filter((m) => m.estado === 'error')

  return (
    <>
      <header className="ajustes-topo">
        <h2>{t('settings.where.title')}</h2>
        <p className="discreto">{t('settings.where.hint')}</p>
      </header>

      <div className="lista-onde">
        <Block
          icone="chip"
          titulo={t('settings.where.server.title')}
          texto={
            owner
              ? t(server?.modo === 'docker' ? 'settings.where.server.docker' : 'settings.where.server.vps', {
                  versao: server?.atual ?? '',
                })
              : local
                ? t('settings.where.server.local')
                : t('settings.where.server.remote', { host: location.host })
          }
          detalhe={
            owner ? { rotulo: t('settings.where.server.detail'), vai: () => ir('servidor') } : undefined
          }
        >
          {owner && <ServerHealth />}
        </Block>

        {pc && computer && (
          <Block
            icone="computador"
            titulo={t('settings.where.computer.title')}
            texto={
              computer.modo === 'local'
                ? t('settings.where.computer.local', {
                    alcance: t(SCOPE[computer.alcance.tipo]),
                    copia: computer.copias.ultima
                      ? t('settings.where.computer.lastBackup', { quando: when(computer.copias.ultima) })
                      : t('settings.where.computer.noBackup'),
                  })
                : t('settings.where.computer.remote')
            }
            detalhe={{ rotulo: t('settings.where.computer.detail'), vai: () => ir('computador') }}
          />
        )}

        <Block
          icone="computador"
          titulo={t('settings.where.machines.title')}
          texto={
            !machines.length
              ? t('settings.where.machines.none')
              : plural('settings.where.machines.on', machines.length, {
                  ligadas: enabled,
                  problemas: withError.length
                    ? t('settings.where.machines.problems', { n: withError.length })
                    : '',
                })
          }
          detalhe={
            machines.length || panel.permissoes.includes('maquinas.gerenciar')
              ? {
                  rotulo: machines.length
                    ? t('settings.where.machines.see')
                    : t('settings.where.machines.add'),
                  vai: () => ir('maquinas'),
                }
              : undefined
          }
        >
          {withError.length > 0 && (
            <ul className="onde-problemas">
              {withError.slice(0, 3).map((m) => (
                <li key={m.id}>
                  <strong>{m.nome}</strong>{' '}
                  <span className="discreto">{m.erro ?? t('settings.where.machines.error')}</span>
                </li>
              ))}
            </ul>
          )}
        </Block>

        <Block
          icone="usuario"
          titulo={t('settings.where.phone.title')}
          texto={t('settings.where.phone.hint')}
        >
          <PairPhoneSection semTitulo />
        </Block>

        {!owner && (
          <details className="bloco-onde instalar-onde">
            <summary>
              <span className="bloco-onde-icone" aria-hidden="true">
                <Icon nome="download" tamanho={18} />
              </span>
              <span className="bloco-onde-texto">
                <strong>{t('settings.where.install.title')}</strong>
                <span className="discreto">{t('settings.where.install.hint')}</span>
              </span>
            </summary>
            <GuidedInstallation />
          </details>
        )}
      </div>
    </>
  )
}
