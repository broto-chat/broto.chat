import { StyleSheet, View } from 'react-native'
import { Broto } from './Broto'
import { SPACE } from './rhythm'
import { TextBlock } from './TextBlock'

export function Empty({ title, text, sleeping }: { title: string; text?: string; sleeping?: boolean }) {
  return (
    <View style={styles.vazio}>
      <Broto size={72} state={sleeping ? 'sleeping' : 'idle'} interactive />
      <TextBlock estilo="destaque" style={{ textAlign: 'center' }}>
        {title}
      </TextBlock>
      {text ? (
        <TextBlock estilo="subtitulo" tom="textoSuave" style={{ textAlign: 'center', maxWidth: 300 }}>
          {text}
        </TextBlock>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  vazio: { alignItems: 'center', gap: SPACE.s, paddingHorizontal: SPACE.xxl, paddingVertical: 64 },
})
