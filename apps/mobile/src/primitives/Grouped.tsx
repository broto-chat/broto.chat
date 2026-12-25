import Ionicons from '@expo/vector-icons/Ionicons'
import { Children, type ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { CANTO, ESPACO, LADO, LINHA_AGRUPADA } from './rhythm'
import { Texto } from './TextBlock'
import { useAgrupado, useCores } from './theme'

export function Secao({
  titulo,
  rodape,
  children,
}: {
  titulo?: string
  rodape?: string
  children: ReactNode
}) {
  const cores = useCores()
  const { cartao } = useAgrupado()
  const itens = Children.toArray(children).filter(Boolean)
  return (
    <View style={estilos.secao}>
      {titulo ? (
        <Texto estilo="subtitulo" peso="600" tom="textoSuave" style={estilos.titulo}>
          {titulo}
        </Texto>
      ) : null}
      <View style={[estilos.cartao, { backgroundColor: cartao }]}>
        {itens.map((item, i) => (
          <View key={i}>
            {i > 0 ? <View style={[estilos.divisoria, { backgroundColor: cores.linha }]} /> : null}
            {item}
          </View>
        ))}
      </View>
      {rodape ? (
        <Texto estilo="nota" tom="textoFraco" style={estilos.titulo}>
          {rodape}
        </Texto>
      ) : null}
    </View>
  )
}

export function LinhaAgrupada({
  rotulo,
  valor,
  inicio,
  aoTocar,
  destrutiva,
  seta,
}: {
  rotulo: string
  valor?: string
  inicio?: ReactNode
  aoTocar?: () => void
  destrutiva?: boolean
  seta?: boolean
}) {
  const cores = useCores()
  return (
    <Pressable
      accessibilityRole={aoTocar ? 'button' : undefined}
      disabled={!aoTocar}
      onPress={aoTocar}
      style={({ pressed }) => [estilos.linha, pressed && { backgroundColor: cores.elevada }]}
    >
      {inicio}
      <Texto tom={destrutiva ? 'erro' : 'texto'} style={{ flex: 1 }} numberOfLines={2}>
        {rotulo}
      </Texto>
      {valor ? (
        <Texto tom="textoSuave" numberOfLines={1} style={{ flexShrink: 1, textAlign: 'right' }}>
          {valor}
        </Texto>
      ) : null}
      {seta ? <Ionicons name="chevron-forward" size={18} color={cores.textoFraco} /> : null}
    </Pressable>
  )
}

const estilos = StyleSheet.create({
  secao: { gap: ESPACO.xs + 2 },
  titulo: { paddingHorizontal: LADO },
  cartao: { borderRadius: CANTO, overflow: 'hidden', borderCurve: 'continuous' },
  divisoria: { height: StyleSheet.hairlineWidth, marginLeft: LADO },
  linha: {
    minHeight: LINHA_AGRUPADA,
    flexDirection: 'row',
    alignItems: 'center',
    gap: ESPACO.m,
    paddingHorizontal: LADO,
    paddingVertical: 10,
  },
})
