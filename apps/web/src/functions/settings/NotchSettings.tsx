import type { ComputerState, NotchSize as Tamanho } from '@broto/types'
import { useT } from '../../common/i18n'
import { Interruptor, Segmented } from '../../primitives/base'
import { Line } from '../../primitives/Line'
import type { Bridge } from './Computer'

type Notch = NonNullable<ComputerState['notch']>

export function NotchSize({ notch, pc }: { notch: Notch; pc: Bridge }) {
  const { t } = useT()
  return (
    <Line titulo={t('settings.notch.size.title')} texto={t('settings.notch.size.hint')}>
      <Segmented<Tamanho>
        rotulo={t('settings.notch.size.title')}
        valor={notch.tamanho ?? 'padrao'}
        opcoes={[
          { valor: 'menor', texto: t('settings.notch.size.smaller') },
          { valor: 'padrao', texto: t('settings.notch.size.default') },
          { valor: 'maior', texto: t('settings.notch.size.larger') },
        ]}
        muda={(v) => pc.muda({ notchTamanho: v })}
      />
    </Line>
  )
}

export function NotchScreens({ notch, pc }: { notch: Notch; pc: Bridge }) {
  const { t } = useT()
  const screens = notch.telas ?? []
  const enabled = new Set(screens.map((x) => x.id))
  const chosen = notch.escolhidas?.filter((id) => enabled.has(id)) ?? null
  const all = !chosen?.length
  if (screens.length < 2 && all) return null
  const main = screens.find((x) => x.principal) ?? screens[0]
  const mark = (id: number, v: boolean) => {
    const current = new Set(chosen ?? [])
    if (v) current.add(id)
    else current.delete(id)
    if (!current.size) return
    pc.muda({ notchTelas: current.size === screens.length ? null : [...current] })
  }
  return (
    <>
      <Line titulo={t('settings.notch.screens.title')} texto={t('settings.notch.screens.hint')}>
        <Segmented
          rotulo={t('settings.notch.screens.title')}
          valor={all ? 'todas' : 'algumas'}
          opcoes={[
            { valor: 'todas', texto: t('settings.notch.screens.all') },
            { valor: 'algumas', texto: t('settings.notch.screens.choose') },
          ]}
          muda={(v) => pc.muda({ notchTelas: v === 'todas' || !main ? null : [main.id] })}
        />
      </Line>
      {!all &&
        screens.map((screen) => (
          <Line
            key={screen.id}
            titulo={screen.nome}
            texto={screen.principal ? t('settings.notch.screens.main') : undefined}
          >
            <Interruptor
              rotulo={t('settings.notch.screens.brotoOn', { nome: screen.nome })}
              ligado={chosen?.includes(screen.id) ?? false}
              muda={(v) => mark(screen.id, v)}
            />
          </Line>
        ))}
    </>
  )
}
