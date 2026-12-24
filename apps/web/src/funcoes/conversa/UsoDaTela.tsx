import { useState } from 'react'
import { api, type ScreenUsage } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { Icone } from '../../primitivas/Icone'

export function UsoDaTela({ maquinaId, agenteId }: { maquinaId: string; agenteId: string }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes)
  const [uso, setUso] = useState<ScreenUsage | null>(null)

  useCarrega(
    (vivo) =>
      api
        .usoTela(ws, maquinaId, agenteId)
        .then((u) => vivo() && setUso(u))
        .catch(() => vivo() && setUso(null)),
    [ws, maquinaId, agenteId],
    { aCada: 15_000 },
  )

  if (!uso) return null
  const nomeDe = (id: string) => agentes?.find((a) => a.id === id)?.nome ?? t('chat.screen.anAgent')
  const atual = uso.atual
  const outros = [
    ...new Set(uso.recentes.filter((u) => u.agenteId !== agenteId).map((u) => nomeDe(u.agenteId))),
  ]
  if (!atual && outros.length === 0) return null
  return (
    <div className="uso-tela">
      {atual && (
        <p className="uso-tela-etiqueta pequeno" role="status">
          <Icone nome="agente" tamanho={14} />
          <span>
            {t('chat.screen.using', { nome: nomeDe(atual.agenteId) })}
            {atual.conversaTitulo ? ` · ${atual.conversaTitulo}` : ''}
          </span>
        </p>
      )}
      {outros.length > 0 && (
        <p className="uso-tela-aviso papel-texto-atencao pequeno">
          <Icone nome="aviso" tamanho={14} />
          <span>{t('chat.screen.othersUsed', { nomes: outros.join(', ') })}</span>
        </p>
      )}
    </div>
  )
}
