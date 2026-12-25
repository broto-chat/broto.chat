import Ionicons from '@expo/vector-icons/Ionicons'
import type { ComponentProps } from 'react'
import { StyleSheet, View } from 'react-native'
import { Glass } from './Glass'
import { PressableView } from './Pressable'
import { TOUCH } from './rhythm'
import { useColors } from './theme'

export function RoundButton({
  icone,
  rotulo,
  aoTocar,
  ponto,
}: {
  icone: ComponentProps<typeof Ionicons>['name']
  rotulo: string
  aoTocar: () => void
  ponto?: boolean
}) {
  const colors = useColors()
  return (
    <PressableView
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      onPress={aoTocar}
      vibra
      escala={0.92}
    >
      <Glass style={styles.botao}>
        <View style={styles.centro}>
          <Ionicons name={icone} size={22} color={colors.texto} />
        </View>
      </Glass>
      {ponto ? (
        <View style={[styles.ponto, { backgroundColor: colors.atencao, borderColor: colors.fundo }]} />
      ) : null}
    </PressableView>
  )
}

const styles = StyleSheet.create({
  botao: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2 },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  ponto: { position: 'absolute', top: 6, right: 6, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
})
