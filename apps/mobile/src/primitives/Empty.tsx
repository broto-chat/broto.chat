import { StyleSheet, View } from 'react-native'
import { Broto } from './Broto'
import { SPACE } from './rhythm'
import { TextBlock } from './TextBlock'

export function Empty({ titulo, texto, dormindo }: { titulo: string; texto?: string; dormindo?: boolean }) {
  return (
    <View style={styles.vazio}>
      <Broto tamanho={72} estado={dormindo ? 'sleeping' : 'idle'} interativo />
      <TextBlock estilo="destaque" style={{ textAlign: 'center' }}>
        {titulo}
      </TextBlock>
      {texto ? (
        <TextBlock estilo="subtitulo" tom="textoSuave" style={{ textAlign: 'center', maxWidth: 300 }}>
          {texto}
        </TextBlock>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  vazio: { alignItems: 'center', gap: SPACE.s, paddingHorizontal: SPACE.xxl, paddingVertical: 64 },
})
