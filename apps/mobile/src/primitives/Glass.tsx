import { BlurView } from 'expo-blur'
import type { ReactNode } from 'react'
import { Platform, type StyleProp, StyleSheet, useColorScheme, View, type ViewStyle } from 'react-native'
import { useColors } from './theme'

export function Glass({ children, style }: { children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const colors = useColors()
  const dark = useColorScheme() !== 'light'
  if (Platform.OS === 'ios')
    return (
      <View style={[styles.base, { borderColor: colors.linha }, style]}>
        <BlurView
          intensity={60}
          tint={dark ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'}
          style={StyleSheet.absoluteFill}
        />
        {children}
      </View>
    )
  return (
    <View style={[styles.base, { backgroundColor: colors.elevada, borderColor: colors.linha }, style]}>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  base: { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderCurve: 'continuous' },
})
