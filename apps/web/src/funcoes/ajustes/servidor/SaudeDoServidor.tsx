import type { InboxHealthServer } from '@broto/types'
import { useState } from 'react'
import { api, type ServerOccupancy } from '../../../cliente/api'
import { go } from '../../../cliente/route'
import { useEstado } from '../../../cliente/store'
import { currentLanguage, useT } from '../../../comum/i18n'
import { useLoad } from '../../../ganchos/load'
import { Button } from '../../../primitivas/base'
import { HealthCard, HealthLine } from '../../../primitivas/Health'
import { Modal } from '../../../primitivas/Modal'
import { noticesNotify } from '../../../primitivas/Notices'

const tamanho = (b: number) =>
  b >= 1024 ** 3
    ? `${(b / 1024 ** 3).toLocaleString(currentLanguage(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} GB`
    : `${Math.max(1, Math.round(b / 1024 ** 2))} MB`

const rolaPara = (id: string) =>
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

export function SaudeDoServidor() {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws)
  const [saude, setSaude] = useState<InboxHealthServer | null>(null)
  const [copiando, setCopiando] = useState(false)
  const [disco, setDisco] = useState<ServerOccupancy | null>(null)
  const [vez, setVez] = useState(0)
  useLoad(
    (vivo) => {
      if (ws && vez >= 0)
        api
          .saudeServidor(ws)
          .then((s) => vivo() && setSaude(s))
          .catch(() => vivo() && setSaude(null))
    },
    [ws, vez],
  )
  if (!saude || !ws) return null

  const copia = async () => {
    setCopiando(true)
    try {
      await api.copiaServidor()
      noticesNotify(t('settings.server.health.backupDone'))
      setVez((v) => v + 1)
    } catch (e) {
      noticesNotify((e as Error).message, { erro: true })
    } finally {
      setCopiando(false)
    }
  }
  const abreDisco = () =>
    api.discoServidor().then(setDisco, (e) => noticesNotify((e as Error).message, { erro: true }))

  const acaoDe = (id: string | undefined, rotulo: string) => {
    switch (id) {
      case 'ver-maquina':
        return { rotulo, aoClicar: () => go(`/w/${ws}/ajustes/maquinas`) }
      case 'copiar':
        return {
          rotulo: copiando ? t('settings.server.health.backingUp') : rotulo,
          aoClicar: () => void copia(),
        }
      case 'atualizar':
        return { rotulo, aoClicar: () => rolaPara('versao-do-servidor') }
      case 'https':
        return { rotulo, aoClicar: () => rolaPara('instalar-servidor') }
      case 'liberar-disco':
        return { rotulo, aoClicar: () => void abreDisco() }
      default:
        return undefined
    }
  }

  return (
    <>
      <HealthCard titulo={t('settings.server.health.title')} estados={saude.linhas.map((l) => l.estado)}>
        {saude.linhas.map((l) => (
          <HealthLine
            key={l.id}
            titulo={l.titulo}
            detalhe={l.detalhe}
            estado={l.estado}
            acao={l.acao ? acaoDe(l.acao.id, l.acao.rotulo) : undefined}
          />
        ))}
      </HealthCard>
      {disco && (
        <Modal
          titulo={t('settings.server.health.usageTitle')}
          texto={
            disco.disco
              ? t('settings.server.health.free', {
                  livre: tamanho(disco.disco.livre),
                  total: tamanho(disco.disco.total),
                })
              : t('settings.server.health.freeUnknown')
          }
          fecha={() => setDisco(null)}
          rodape={
            disco.copiasAntigas > 0 ? (
              <Button
                tipo="principal"
                onClick={async () => {
                  try {
                    const r = await api.apagaCopiasAntigas()
                    noticesNotify(
                      t('settings.server.health.deleted', { n: r.apagadas, tamanho: tamanho(r.bytes) }),
                    )
                    setDisco(null)
                    setVez((v) => v + 1)
                  } catch (e) {
                    noticesNotify((e as Error).message, { erro: true })
                  }
                }}
              >
                {t('settings.server.health.deleteOld', { tamanho: tamanho(disco.copiasAntigas) })}
              </Button>
            ) : undefined
          }
        >
          <ul className="ocupacao-servidor">
            {disco.partes
              .filter((p) => p.bytes > 0)
              .map((p) => (
                <li key={p.id}>
                  <span>{p.nome}</span>
                  <span className="discreto">{tamanho(p.bytes)}</span>
                </li>
              ))}
          </ul>
          <p className="discreto pequeno">
            {disco.copiasAntigas > 0
              ? t('settings.server.health.hintOld')
              : t('settings.server.health.hintNoOld')}
            {disco.completo ? '' : ` ${t('settings.server.health.partial')}`}
          </p>
        </Modal>
      )}
    </>
  )
}
