import { Image } from 'expo-image'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useEstado } from '@/cliente/estado'
import { t } from '@/comum/i18n'
import { useIntervalo } from '@/ganchos/tempo'
import { useCores } from '@/primitivas/tema'

export default function TelaDoAgente() {
  const { agente: id } = useLocalSearchParams<{ agente: string }>()
  const cores = useCores()
  const agente = useEstado((e) => e.agentes.find((a) => a.id === id))
  const cliente = useEstado((e) => e.cliente)
  const ws = useEstado((e) => e.workspaceId)
  const [url, setUrl] = useState('')
  const [erro, setErro] = useState('')
  const maquina = agente?.maquinaId
  useIntervalo(
    () => {
      if (cliente && ws && maquina && agente) setUrl(cliente.urlDaTela(ws, maquina, agente.id))
    },
    cliente && ws && maquina ? 2000 : null,
    true,
    [cliente, ws, maquina, agente?.id],
  )
  return (
    <View style={[estilos.tela, { backgroundColor: cores.moldura }]}>
      <Stack.Screen
        options={{ title: agente ? t('screen.title', { name: agente.nome }) : t('screen.titleBare') }}
      />
      {url && cliente ? (
        <Image
          source={{ uri: url, headers: { authorization: `Bearer ${cliente.sessao}` } }}
          style={estilos.foto}
          contentFit="contain"
          transition={150}
          cachePolicy="none"
          accessibilityLabel={t('screen.label', { name: agente?.nome ?? t('screen.agentFallback') })}
          onError={() => setErro(t('screen.error'))}
          onLoad={() => setErro('')}
        />
      ) : null}
      {erro ? (
        <Text style={{ color: cores.textoSuave, padding: 16, textAlign: 'center' }}>{erro}</Text>
      ) : null}
      <Text style={{ color: cores.textoFraco, fontSize: 12, padding: 12, textAlign: 'center' }}>
        Assistindo. Para assumir o mouse e o teclado, use o computador.
      </Text>
    </View>
  )
}

const estilos = StyleSheet.create({
  tela: { flex: 1, justifyContent: 'center' },
  foto: { width: '100%', aspectRatio: 16 / 10 },
})
