import { translate } from '@broto/types'
import { Animated, StyleSheet, View } from 'react-native'
import { usePulso } from '../hooks/animation'
import { AVATAR_LISTA, ESPACO, LADO, LINHA_LISTA } from './rhythm'
import { useCores } from './theme'

export function EsqueletoDeLista({ linhas = 6 }: { linhas?: number }) {
  const cores = useCores()
  const pulso = usePulso(0.5, 1, 700)
  return (
    <Animated.View style={{ opacity: pulso }} accessibilityLabel={translate('common.loading')}>
      {Array.from({ length: linhas }, (_, i) => (
        <View key={i} style={estilos.linha}>
          <View style={[estilos.avatar, { backgroundColor: cores.elevada }]} />
          <View style={{ flex: 1, gap: ESPACO.s }}>
            <View style={[estilos.barra, { width: '45%', backgroundColor: cores.elevada }]} />
            <View style={[estilos.barra, { width: '80%', backgroundColor: cores.superficie }]} />
          </View>
        </View>
      ))}
    </Animated.View>
  )
}

const estilos = StyleSheet.create({
  linha: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ESPACO.m,
    paddingHorizontal: LADO,
    minHeight: LINHA_LISTA,
  },
  avatar: { width: AVATAR_LISTA, height: AVATAR_LISTA, borderRadius: AVATAR_LISTA / 2 },
  barra: { height: 12, borderRadius: 6 },
})
