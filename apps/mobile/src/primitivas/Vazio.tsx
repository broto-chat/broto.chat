import { StyleSheet, View } from 'react-native'
import { Broto } from './Broto'
import { ESPACO } from './ritmo'
import { Texto } from './Texto'

export function Vazio({ titulo, texto, dormindo }: { titulo: string; texto?: string; dormindo?: boolean }) {
  return (
    <View style={estilos.vazio}>
      <Broto tamanho={72} estado={dormindo ? 'dormindo' : 'parado'} interativo />
      <Texto estilo="destaque" style={{ textAlign: 'center' }}>
        {titulo}
      </Texto>
      {texto ? (
        <Texto estilo="subtitulo" tom="textoSuave" style={{ textAlign: 'center', maxWidth: 300 }}>
          {texto}
        </Texto>
      ) : null}
    </View>
  )
}

const estilos = StyleSheet.create({
  vazio: { alignItems: 'center', gap: ESPACO.s, paddingHorizontal: ESPACO.xxl, paddingVertical: 64 },
})
