import Ionicons from '@expo/vector-icons/Ionicons'
import type { ComponentProps } from 'react'
import { StyleSheet, View } from 'react-native'
import { Pressionavel } from './Pressionavel'
import { TOQUE } from './ritmo'
import { useCores } from './tema'
import { Vidro } from './Vidro'

export function BotaoRedondo({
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
  const cores = useCores()
  return (
    <Pressionavel
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      onPress={aoTocar}
      vibra
      escala={0.92}
    >
      <Vidro style={estilos.botao}>
        <View style={estilos.centro}>
          <Ionicons name={icone} size={22} color={cores.texto} />
        </View>
      </Vidro>
      {ponto ? (
        <View style={[estilos.ponto, { backgroundColor: cores.atencao, borderColor: cores.fundo }]} />
      ) : null}
    </Pressionavel>
  )
}

const estilos = StyleSheet.create({
  botao: { width: TOQUE, height: TOQUE, borderRadius: TOQUE / 2 },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  ponto: { position: 'absolute', top: 6, right: 6, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
})
