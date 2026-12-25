import type { Agent } from '@broto/types'
import { StyleSheet, View } from 'react-native'
import Animated, { ZoomIn, ZoomOut } from 'react-native-reanimated'
import { BrotoDoAgente } from './Broto'
import { Texto } from './TextBlock'
import { useCores } from './theme'

export function RostoComSelo({
  agente,
  tamanho,
  naoLidas = 0,
  fundo,
}: {
  agente?: Pick<Agent, 'id' | 'cor' | 'estado' | 'expressao' | 'chapeu'>
  tamanho: number
  naoLidas?: number
  fundo?: string
}) {
  const cores = useCores()
  const anel = fundo ?? cores.fundo
  const esperando = agente?.estado === 'waiting'
  const selo = Math.min(22, Math.round(tamanho * 0.36))
  return (
    <View style={{ width: tamanho, height: tamanho }}>
      {agente ? (
        <BrotoDoAgente agente={agente} tamanho={tamanho} />
      ) : (
        <View
          style={[
            estilos.canal,
            { width: tamanho, height: tamanho, borderRadius: tamanho / 2, backgroundColor: cores.elevada },
          ]}
        >
          <Texto estilo="titulo2" tom="textoSuave">
            #
          </Texto>
        </View>
      )}
      {naoLidas > 0 ? (
        <Animated.View
          entering={ZoomIn.duration(220)}
          exiting={ZoomOut.duration(160)}
          style={[
            estilos.selo,
            {
              minWidth: selo + 6,
              height: selo + 6,
              borderRadius: (selo + 6) / 2,
              backgroundColor: cores.erro,
              borderColor: anel,
            },
          ]}
        >
          <Texto
            estilo="legenda"
            peso="700"
            numerico
            style={{ color: cores.sobreAcento, fontSize: 12, lineHeight: 14 }}
          >
            {naoLidas > 99 ? '99+' : naoLidas}
          </Texto>
        </Animated.View>
      ) : esperando ? (
        <Animated.View
          entering={ZoomIn.duration(220)}
          style={[estilos.ponto, { backgroundColor: cores.atencao, borderColor: anel }]}
        />
      ) : null}
    </View>
  )
}

const estilos = StyleSheet.create({
  canal: { alignItems: 'center', justifyContent: 'center' },
  selo: {
    position: 'absolute',
    top: -2,
    right: -4,
    paddingHorizontal: 5,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ponto: {
    position: 'absolute',
    bottom: 1,
    right: 1,
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 3,
  },
})
