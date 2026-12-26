import type { InboxHealthServer } from '@broto/types'
import { useState } from 'react'
import { api, type ServerOccupancy } from '../../../client/api'
import { go } from '../../../client/route'
import { useAppState } from '../../../client/store'
import { currentLanguage, useT } from '../../../common/i18n'
import { useLoad } from '../../../hooks/load'
import { Button } from '../../../primitives/base'
import { HealthCard, HealthLine } from '../../../primitives/Health'
import { Modal } from '../../../primitives/Modal'
import { noticesNotify } from '../../../primitives/Notices'

const size = (b: number) =>
  b >= 1024 ** 3
    ? `${(b / 1024 ** 3).toLocaleString(currentLanguage(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} GB`
    : `${Math.max(1, Math.round(b / 1024 ** 2))} MB`

const PARTS = {
  banco: 'settings.server.health.part.database',
  copias: 'settings.server.health.part.backups',
  arquivos: 'settings.server.health.part.files',
  agentes: 'settings.server.health.part.agents',
  voz: 'settings.server.health.part.voice',
  outros: 'settings.server.health.part.others',
} as const

const scrollFor = (id: string) => {
  const target = document.getElementById(id)
  target?.closest('details')?.setAttribute('open', '')
  target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

export function ServerHealth() {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws)
  const [health, setHealth] = useState<InboxHealthServer | null>(null)
  const [copying, setCopying] = useState(false)
  const [disk, setDisk] = useState<ServerOccupancy | null>(null)
  const [time, setTime] = useState(0)
  useLoad(
    (alive) => {
      if (ws && time >= 0)
        api
          .saudeServidor(ws)
          .then((s) => alive() && setHealth(s))
          .catch(() => alive() && setHealth(null))
    },
    [ws, time],
  )
  if (!health || !ws) return null

  const copy = async () => {
    setCopying(true)
    try {
      await api.copiaServidor()
      noticesNotify(t('settings.server.health.backupDone'))
      setTime((v) => v + 1)
    } catch (e) {
      noticesNotify((e as Error).message, { erro: true })
    } finally {
      setCopying(false)
    }
  }
  const openDisk = () =>
    api.discoServidor().then(setDisk, (e) => noticesNotify((e as Error).message, { erro: true }))

  const actionOf = (id: string | undefined, label: string) => {
    switch (id) {
      case 'ver-maquina':
        return { rotulo: label, aoClicar: () => go(`/w/${ws}/settings/machines`) }
      case 'copiar':
        return {
          rotulo: copying ? t('settings.server.health.backingUp') : label,
          aoClicar: () => void copy(),
        }
      case 'atualizar':
        return { rotulo: label, aoClicar: () => scrollFor('versao-do-servidor') }
      case 'https':
        return { rotulo: label, aoClicar: () => scrollFor('instalar-servidor') }
      case 'liberar-disco':
        return { rotulo: label, aoClicar: () => void openDisk() }
      default:
        return undefined
    }
  }

  return (
    <>
      <HealthCard titulo={t('settings.server.health.title')} estados={health.linhas.map((l) => l.estado)}>
        {health.linhas.map((l) => (
          <HealthLine
            key={l.id}
            titulo={l.titulo}
            detalhe={l.detalhe}
            estado={l.estado}
            uso={l.uso}
            acao={l.acao ? actionOf(l.acao.id, l.acao.rotulo) : undefined}
          />
        ))}
      </HealthCard>
      {disk && (
        <Modal
          titulo={t('settings.server.health.usageTitle')}
          texto={
            disk.disco
              ? t('settings.server.health.free', {
                  livre: size(disk.disco.livre),
                  total: size(disk.disco.total),
                })
              : t('settings.server.health.freeUnknown')
          }
          fecha={() => setDisk(null)}
          rodape={
            disk.copiasAntigas > 0 ? (
              <Button
                tipo="principal"
                onClick={async () => {
                  try {
                    const r = await api.apagaCopiasAntigas()
                    noticesNotify(
                      t('settings.server.health.deleted', { n: r.apagadas, tamanho: size(r.bytes) }),
                    )
                    setDisk(null)
                    setTime((v) => v + 1)
                  } catch (e) {
                    noticesNotify((e as Error).message, { erro: true })
                  }
                }}
              >
                {t('settings.server.health.deleteOld', { tamanho: size(disk.copiasAntigas) })}
              </Button>
            ) : undefined
          }
        >
          <ul className="ocupacao-servidor">
            {disk.partes
              .filter((p) => p.bytes > 0)
              .map((p) => (
                <li key={p.id}>
                  <span>{p.id in PARTS ? t(PARTS[p.id as keyof typeof PARTS]) : p.nome}</span>
                  <span className="discreto">{size(p.bytes)}</span>
                </li>
              ))}
          </ul>
          <p className="discreto pequeno">
            {disk.copiasAntigas > 0
              ? t('settings.server.health.hintOld')
              : t('settings.server.health.hintNoOld')}
            {disk.completo ? '' : ` ${t('settings.server.health.partial')}`}
          </p>
        </Modal>
      )}
    </>
  )
}
