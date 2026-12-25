import { BlurView } from 'expo-blur'
import type { ReactNode } from 'react'
import { Platform, type StyleProp, StyleSheet, useColorScheme, View, type ViewStyle } from 'react-native'
import { useCores } from './theme'

export function Vidro({ children, style }: { children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const cores = useCores()
  const escuro = useColorScheme() !== 'light'
  if (Platform.OS === 'ios')
    return (
      <View style={[estilos.base, { borderColor: cores.linha }, style]}>
        <BlurView
          intensity={60}
          tint={escuro ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'}
          style={StyleSheet.absoluteFill}
        />
        {children}
      </View>
    )
  return (
    <View style={[estilos.base, { backgroundColor: cores.elevada, borderColor: cores.linha }, style]}>
      {children}
    </View>
  )
}

const estilos = StyleSheet.create({
  base: { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderCurve: 'continuous' },
})
