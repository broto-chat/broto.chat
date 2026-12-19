import type { Agente } from '@broto/tipos'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'
import { SAIDA } from './movimento'
import { Pressionavel } from './Pressionavel'
import { RostoComSelo } from './RostoComSelo'
import { ESPACO, LADO } from './ritmo'
import { Texto } from './Texto'

export const ROSTO_DA_LINHA = 60

export function LinhaDeConversa({
  agente,
  nome,
  detalhe,
  hora,
  previa,
  naoLidas = 0,
  ordem = 0,
  aoTocar,
  rotulo,
}: {
  agente?: Pick<Agente, 'id' | 'cor' | 'estado' | 'expressao' | 'chapeu'>
  nome: string
  detalhe?: string
  hora?: string
  previa: ReactNode
  naoLidas?: number
  ordem?: number
  aoTocar: () => void
  rotulo?: string
}) {
  return (
    <Animated.View
      entering={FadeInDown.duration(260)
        .delay(Math.min(ordem, 10) * 24)
        .easing(SAIDA)
        .withInitialValues({ opacity: 0, transform: [{ translateY: 8 }] })}
    >
      <Pressionavel
        accessibilityRole="button"
        accessibilityLabel={rotulo ?? nome}
        onPress={aoTocar}
        escala={0.985}
        style={estilos.linha}
      >
        <RostoComSelo agente={agente} tamanho={ROSTO_DA_LINHA} naoLidas={naoLidas} />
        <View style={estilos.meio}>
          <View style={estilos.topo}>
            <View style={estilos.nomes}>
              <Texto estilo="nomeConversa" numberOfLines={1} style={{ flexShrink: 1 }}>
                {nome}
              </Texto>
              {detalhe ? (
                <Texto estilo="detalheConversa" tom="textoFraco" numberOfLines={1} style={estilos.detalhe}>
                  {detalhe}
                </Texto>
              ) : null}
            </View>
            {hora ? (
              <Texto estilo="horaConversa" tom={naoLidas ? 'texto' : 'textoFraco'} numerico>
                {hora}
              </Texto>
            ) : null}
          </View>
          {typeof previa === 'string' ? (
            <Texto estilo="detalheConversa" tom={naoLidas ? 'texto' : 'textoSuave'} numberOfLines={1}>
              {previa}
            </Texto>
          ) : (
            previa
          )}
        </View>
      </Pressionavel>
    </Animated.View>
  )
}

const estilos = StyleSheet.create({
  linha: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ESPACO.m + 2,
    paddingHorizontal: LADO,
    paddingVertical: ESPACO.s,
    minHeight: 76,
  },
  meio: { flex: 1, minWidth: 0, gap: 1 },
  topo: { flexDirection: 'row', alignItems: 'baseline', gap: ESPACO.s },
  nomes: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'baseline', gap: 6, overflow: 'hidden' },
  detalhe: { flexGrow: 1, flexBasis: 0, minWidth: 64 },
})
