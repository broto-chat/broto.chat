import type { EstadoComputador, TamanhoDoNotch as Tamanho } from '@broto/tipos'
import { useT } from '../../comum/i18n'
import { Interruptor, Segmentado } from '../../primitivas/base'
import { Linha } from '../../primitivas/Linha'
import type { Ponte } from './Computador'

type Notch = NonNullable<EstadoComputador['notch']>

export function TamanhoDoNotch({ notch, pc }: { notch: Notch; pc: Ponte }) {
  const { t } = useT()
  return (
    <Linha titulo={t('settings.notch.size.title')} texto={t('settings.notch.size.hint')}>
      <Segmentado<Tamanho>
        rotulo={t('settings.notch.size.title')}
        valor={notch.tamanho ?? 'padrao'}
        opcoes={[
          { valor: 'menor', texto: t('settings.notch.size.smaller') },
          { valor: 'padrao', texto: t('settings.notch.size.default') },
          { valor: 'maior', texto: t('settings.notch.size.larger') },
        ]}
        muda={(v) => pc.muda({ notchTamanho: v })}
      />
    </Linha>
  )
}

export function TelasDoNotch({ notch, pc }: { notch: Notch; pc: Ponte }) {
  const { t } = useT()
  const telas = notch.telas ?? []
  const ligadas = new Set(telas.map((x) => x.id))
  const escolhidas = notch.escolhidas?.filter((id) => ligadas.has(id)) ?? null
  const todas = !escolhidas?.length
  if (telas.length < 2 && todas) return null
  const principal = telas.find((x) => x.principal) ?? telas[0]
  const marca = (id: number, v: boolean) => {
    const atual = new Set(escolhidas ?? [])
    if (v) atual.add(id)
    else atual.delete(id)
    if (!atual.size) return
    pc.muda({ notchTelas: atual.size === telas.length ? null : [...atual] })
  }
  return (
    <>
      <Linha titulo={t('settings.notch.screens.title')} texto={t('settings.notch.screens.hint')}>
        <Segmentado
          rotulo={t('settings.notch.screens.title')}
          valor={todas ? 'todas' : 'algumas'}
          opcoes={[
            { valor: 'todas', texto: t('settings.notch.screens.all') },
            { valor: 'algumas', texto: t('settings.notch.screens.choose') },
          ]}
          muda={(v) => pc.muda({ notchTelas: v === 'todas' || !principal ? null : [principal.id] })}
        />
      </Linha>
      {!todas &&
        telas.map((tela) => (
          <Linha
            key={tela.id}
            titulo={tela.nome}
            texto={tela.principal ? t('settings.notch.screens.main') : undefined}
          >
            <Interruptor
              rotulo={t('settings.notch.screens.brotoOn', { nome: tela.nome })}
              ligado={escolhidas?.includes(tela.id) ?? false}
              muda={(v) => marca(tela.id, v)}
            />
          </Linha>
        ))}
    </>
  )
}
