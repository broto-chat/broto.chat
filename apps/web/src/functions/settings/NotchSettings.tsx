import type { ComputerState, NotchSize as Tamanho } from '@broto/types'
import { useT } from '../../common/i18n'
import { Interruptor, Segmented } from '../../primitives/base'
import { Line } from '../../primitives/Line'
import type { Bridge } from './Computer'

type Notch = NonNullable<ComputerState['notch']>

export function NotchSize({ notch, pc }: { notch: Notch; pc: Bridge }) {
  const { t } = useT()
  return (
    <Line title={t('settings.notch.size.title')} text={t('settings.notch.size.hint')}>
      <Segmented<Tamanho>
        label={t('settings.notch.size.title')}
        value={notch.tamanho ?? 'padrao'}
        options={[
          { valor: 'menor', texto: t('settings.notch.size.smaller') },
          { valor: 'padrao', texto: t('settings.notch.size.default') },
          { valor: 'maior', texto: t('settings.notch.size.larger') },
        ]}
        onChange={(v) => pc.muda({ notchTamanho: v })}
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
      <Line title={t('settings.notch.screens.title')} text={t('settings.notch.screens.hint')}>
        <Segmented
          label={t('settings.notch.screens.title')}
          value={all ? 'todas' : 'algumas'}
          options={[
            { valor: 'todas', texto: t('settings.notch.screens.all') },
            { valor: 'algumas', texto: t('settings.notch.screens.choose') },
          ]}
          onChange={(v) => pc.muda({ notchTelas: v === 'todas' || !main ? null : [main.id] })}
        />
      </Line>
      {!all &&
        screens.map((screen) => (
          <Line
            key={screen.id}
            title={screen.nome}
            text={screen.principal ? t('settings.notch.screens.main') : undefined}
          >
            <Interruptor
              label={t('settings.notch.screens.brotoOn', { nome: screen.nome })}
              enabled={chosen?.includes(screen.id) ?? false}
              onChange={(v) => mark(screen.id, v)}
            />
          </Line>
        ))}
    </>
  )
}
