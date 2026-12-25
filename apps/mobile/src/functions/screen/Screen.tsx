import { Image } from 'expo-image'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useAppState } from '@/client/state'
import { t } from '@/common/i18n'
import { useInterval } from '@/hooks/time'
import { useColors } from '@/primitives/theme'

export default function AgentScreen() {
  const { agente: id } = useLocalSearchParams<{ agente: string }>()
  const colors = useColors()
  const agent = useAppState((e) => e.agentes.find((a) => a.id === id))
  const client = useAppState((e) => e.cliente)
  const ws = useAppState((e) => e.workspaceId)
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const machine = agent?.maquinaId
  useInterval(
    () => {
      if (client && ws && machine && agent) setUrl(client.urlDaTela(ws, machine, agent.id))
    },
    client && ws && machine ? 2000 : null,
    true,
    [client, ws, machine, agent?.id],
  )
  return (
    <View style={[styles.tela, { backgroundColor: colors.moldura }]}>
      <Stack.Screen
        options={{ title: agent ? t('screen.title', { name: agent.nome }) : t('screen.titleBare') }}
      />
      {url && client ? (
        <Image
          source={{ uri: url, headers: { authorization: `Bearer ${client.sessao}` } }}
          style={styles.foto}
          contentFit="contain"
          transition={150}
          cachePolicy="none"
          accessibilityLabel={t('screen.label', { name: agent?.nome ?? t('screen.agentFallback') })}
          onError={() => setError(t('screen.error'))}
          onLoad={() => setError('')}
        />
      ) : null}
      {error ? (
        <Text style={{ color: colors.textoSuave, padding: 16, textAlign: 'center' }}>{error}</Text>
      ) : null}
      <Text style={{ color: colors.textoFraco, fontSize: 12, padding: 12, textAlign: 'center' }}>
        Assistindo. Para assumir o mouse e o teclado, use o computador.
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  tela: { flex: 1, justifyContent: 'center' },
  foto: { width: '100%', aspectRatio: 16 / 10 },
})
