import { translate } from '@broto/types'
import { Animated, StyleSheet, View } from 'react-native'
import { usePulse } from '../hooks/animation'
import { AVATAR_LIST, LIST_LINE, SIDE, SPACE } from './rhythm'
import { useColors } from './theme'

export function ListSkeleton({ linhas = 6 }: { linhas?: number }) {
  const colors = useColors()
  const pulse = usePulse(0.5, 1, 700)
  return (
    <Animated.View style={{ opacity: pulse }} accessibilityLabel={translate('common.loading')}>
      {Array.from({ length: linhas }, (_, i) => (
        <View key={i} style={styles.linha}>
          <View style={[styles.avatar, { backgroundColor: colors.elevada }]} />
          <View style={{ flex: 1, gap: SPACE.s }}>
            <View style={[styles.barra, { width: '45%', backgroundColor: colors.elevada }]} />
            <View style={[styles.barra, { width: '80%', backgroundColor: colors.superficie }]} />
          </View>
        </View>
      ))}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  linha: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.m,
    paddingHorizontal: SIDE,
    minHeight: LIST_LINE,
  },
  avatar: { width: AVATAR_LIST, height: AVATAR_LIST, borderRadius: AVATAR_LIST / 2 },
  barra: { height: 12, borderRadius: 6 },
})
