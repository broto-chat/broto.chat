import Constants from 'expo-constants'
import { ScrollView, StyleSheet, View } from 'react-native'
import { exit } from '@/client/session'
import { useAppState } from '@/client/state'
import { t } from '@/common/i18n'
import { Broto } from '@/primitives/Broto'
import { GroupedLine, Section } from '@/primitives/Grouped'
import { SIDE, SPACE } from '@/primitives/rhythm'
import { TextBlock } from '@/primitives/TextBlock'
import { useGrouped } from '@/primitives/theme'

export default function Settings() {
  const grouped = useGrouped()
  const person = useAppState((e) => e.pessoa)
  const time = useAppState((e) => e.nomeDoTime)
  const base = useAppState((e) => e.cliente?.base ?? '')
  const onAlive = useAppState((e) => e.aoVivo)
  return (
    <ScrollView
      style={{ backgroundColor: grouped.pagina }}
      contentContainerStyle={styles.tela}
      contentInsetAdjustmentBehavior="automatic"
      alwaysBounceVertical={false}
    >
      <View style={styles.eu}>
        <View style={[styles.foto, { backgroundColor: grouped.cartao }]}>
          <TextBlock estilo="titulo1" tom="textoSuave">
            {(person?.nome ?? '?').slice(0, 1).toUpperCase()}
          </TextBlock>
        </View>
        <TextBlock estilo="titulo3">{person?.nome}</TextBlock>
        <TextBlock estilo="subtitulo" tom="textoSuave">
          {person?.email}
        </TextBlock>
      </View>
      <Section titulo={t('settings.team')}>
        <GroupedLine rotulo={t('settings.name')} valor={time} />
        <GroupedLine rotulo={t('settings.server')} valor={base.replace(/^https?:\/\//, '')} />
        <GroupedLine
          rotulo={t('settings.live')}
          valor={onAlive ? t('settings.connected') : t('settings.reconnecting')}
        />
      </Section>
      <Section rodape={t('settings.footer')}>
        <GroupedLine rotulo={t('settings.signOut')} destrutiva aoTocar={() => void exit()} />
      </Section>
      <View style={styles.sobre}>
        <Broto tamanho={40} interativo />
        <TextBlock estilo="nota" tom="textoFraco">
          broto {Constants.expoConfig?.version ?? ''}
        </TextBlock>
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  tela: { padding: SIDE, gap: SPACE.xl, paddingTop: SPACE.xl },
  eu: { alignItems: 'center', gap: 2 },
  foto: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACE.s,
  },
  sobre: { alignItems: 'center', gap: SPACE.xs, paddingTop: SPACE.l },
})
