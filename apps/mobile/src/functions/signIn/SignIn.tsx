import Ionicons from '@expo/vector-icons/Ionicons'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { router } from 'expo-router'
import { useRef, useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { linkReason, readPairingLink } from '@/client/link'
import { enter } from '@/client/session'
import { t } from '@/common/i18n'
import { Broto } from '@/primitives/Broto'
import { Button } from '@/primitives/Button'
import { CORNER, SIDE, SPACE, TOUCH } from '@/primitives/rhythm'
import { TextBlock } from '@/primitives/TextBlock'
import { useColors } from '@/primitives/theme'

export default function SignIn() {
  const colors = useColors()
  const [permission, requestPermission] = useCameraPermissions()
  const [link, setLink] = useState('')
  const [error, setError] = useState('')
  const [entrando, setEntrando] = useState(false)
  const [readingQr, setReadingQr] = useState(false)
  const reading = useRef(false)
  const camera = Platform.OS !== 'web'

  const attempt = async (text: string) => {
    if (reading.current) return
    const p = readPairingLink(text)
    if (!p) {
      setError(linkReason(text))
      return
    }
    reading.current = true
    setEntrando(true)
    setError('')
    try {
      await enter(p)
      router.replace('/')
    } catch (e) {
      setError(e instanceof Error ? e.message : t('login.failed'))
      setReadingQr(false)
    } finally {
      reading.current = false
      setEntrando(false)
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.fundo }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.tela} keyboardShouldPersistTaps="handled">
          <View style={styles.topo}>
            <Broto tamanho={96} interativo reacao="pulinho" />
            <TextBlock estilo="tituloGrande" style={{ textAlign: 'center' }}>
              broto
            </TextBlock>
            <TextBlock estilo="corpo" tom="textoSuave" style={{ textAlign: 'center', maxWidth: 320 }}>
              {t('login.tagline')}
            </TextBlock>
          </View>

          {readingQr && permission?.granted ? (
            <View style={[styles.camera, { borderColor: colors.linha }]}>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={entrando ? undefined : ({ data }) => void attempt(data)}
              />
              <View style={[styles.mira, { borderColor: colors.atencao }]} />
            </View>
          ) : (
            <View style={[styles.passos, { backgroundColor: colors.superficie }]}>
              {[
                ['desktop-outline', t('login.step1')],
                ['settings-outline', t('login.step2')],
                ['qr-code-outline', t('login.step3')],
              ].map(([icon, text], i) => (
                <View key={text} style={styles.passo}>
                  <View style={[styles.numero, { backgroundColor: colors.elevada }]}>
                    <TextBlock estilo="nota" peso="600" tom="textoSuave">
                      {i + 1}
                    </TextBlock>
                  </View>
                  <TextBlock estilo="chamada" style={{ flex: 1 }}>
                    {text}
                  </TextBlock>
                  <Ionicons name={icon as 'qr-code-outline'} size={20} color={colors.textoFraco} />
                </View>
              ))}
            </View>
          )}

          {camera ? (
            <Button
              rotulo={readingQr ? t('login.closeCamera') : t('login.readQr')}
              tipo={readingQr ? 'tonal' : 'principal'}
              icone={
                readingQr ? undefined : (
                  <Ionicons name="qr-code-outline" size={20} color={colors.sobrePrincipal} />
                )
              }
              aoTocar={() => {
                if (readingQr) setReadingQr(false)
                else void requestPermission().then((p) => setReadingQr(p.granted))
              }}
            />
          ) : null}

          <View style={styles.colar}>
            <TextBlock estilo="nota" tom="textoSuave">
              {t('login.orPaste')}
            </TextBlock>
            <TextInput
              value={link}
              onChangeText={setLink}
              autoCapitalize="none"
              autoCorrect={false}
              inputMode="url"
              placeholder="https://seu-broto/parear#bilhete=…"
              placeholderTextColor={colors.textoFraco}
              accessibilityLabel={t('login.linkLabel')}
              onSubmitEditing={() => void attempt(link)}
              style={[styles.entrada, { color: colors.texto, backgroundColor: colors.superficie }]}
            />
            <Button
              tipo={camera ? 'tonal' : 'principal'}
              rotulo={t('login.submit')}
              ocupado={entrando}
              desligado={!link.trim()}
              aoTocar={() => void attempt(link)}
            />
            {error ? (
              <TextBlock estilo="subtitulo" tom="erro">
                {error}
              </TextBlock>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  tela: { padding: SIDE + SPACE.s, gap: SPACE.xl, flexGrow: 1, justifyContent: 'center' },
  topo: { alignItems: 'center', gap: SPACE.s },
  passos: { borderRadius: CORNER, borderCurve: 'continuous', paddingVertical: SPACE.xs },
  passo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.m,
    paddingHorizontal: SIDE,
    minHeight: 52,
  },
  numero: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  camera: {
    aspectRatio: 1,
    width: '100%',
    maxWidth: 360,
    alignSelf: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mira: { width: '62%', aspectRatio: 1, borderWidth: 3, borderRadius: 20 },
  colar: { gap: SPACE.s },
  entrada: { minHeight: TOUCH + 4, borderRadius: 12, paddingHorizontal: SIDE, fontSize: 16 },
})
