import Ionicons from '@expo/vector-icons/Ionicons'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { router } from 'expo-router'
import { useRef, useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { leLinkDePareamento, motivoDoLink } from '@/cliente/link'
import { entra } from '@/cliente/sessao'
import { Botao } from '@/primitivas/Botao'
import { Broto } from '@/primitivas/Broto'
import { CANTO, ESPACO, LADO, TOQUE } from '@/primitivas/ritmo'
import { Texto } from '@/primitivas/Texto'
import { useCores } from '@/primitivas/tema'

export default function Entrar() {
  const cores = useCores()
  const [permissao, pedePermissao] = useCameraPermissions()
  const [link, setLink] = useState('')
  const [erro, setErro] = useState('')
  const [entrando, setEntrando] = useState(false)
  const [lendoQr, setLendoQr] = useState(false)
  const lendo = useRef(false)
  const camera = Platform.OS !== 'web'

  const tenta = async (texto: string) => {
    if (lendo.current) return
    const p = leLinkDePareamento(texto)
    if (!p) {
      setErro(motivoDoLink(texto))
      return
    }
    lendo.current = true
    setEntrando(true)
    setErro('')
    try {
      await entra(p)
      router.replace('/')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não deu para entrar.')
      setLendoQr(false)
    } finally {
      lendo.current = false
      setEntrando(false)
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: cores.fundo }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={estilos.tela} keyboardShouldPersistTaps="handled">
          <View style={estilos.topo}>
            <Broto tamanho={96} interativo reacao="pulinho" />
            <Texto estilo="tituloGrande" style={{ textAlign: 'center' }}>
              broto
            </Texto>
            <Texto estilo="corpo" tom="textoSuave" style={{ textAlign: 'center', maxWidth: 320 }}>
              Seu time de agentes no bolso. Entre com o QR do seu broto, no computador ou na VPS.
            </Texto>
          </View>

          {lendoQr && permissao?.granted ? (
            <View style={[estilos.camera, { borderColor: cores.linha }]}>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={entrando ? undefined : ({ data }) => void tenta(data)}
              />
              <View style={[estilos.mira, { borderColor: cores.atencao }]} />
            </View>
          ) : (
            <View style={[estilos.passos, { backgroundColor: cores.superficie }]}>
              {[
                [
                  'desktop-outline',
                  'Abra o seu broto: no app do computador ou no navegador, pelo endereço da VPS.',
                ],
                ['settings-outline', 'Vá em Ajustes e depois Celular.'],
                ['qr-code-outline', 'Aponte a câmera para o QR.'],
              ].map(([icone, texto], i) => (
                <View key={texto} style={estilos.passo}>
                  <View style={[estilos.numero, { backgroundColor: cores.elevada }]}>
                    <Texto estilo="nota" peso="600" tom="textoSuave">
                      {i + 1}
                    </Texto>
                  </View>
                  <Texto estilo="chamada" style={{ flex: 1 }}>
                    {texto}
                  </Texto>
                  <Ionicons name={icone as 'qr-code-outline'} size={20} color={cores.textoFraco} />
                </View>
              ))}
            </View>
          )}

          {camera ? (
            <Botao
              rotulo={lendoQr ? 'Fechar a câmera' : 'Ler o QR'}
              tipo={lendoQr ? 'tonal' : 'principal'}
              icone={
                lendoQr ? undefined : (
                  <Ionicons name="qr-code-outline" size={20} color={cores.sobrePrincipal} />
                )
              }
              aoTocar={() => {
                if (lendoQr) setLendoQr(false)
                else void pedePermissao().then((p) => setLendoQr(p.granted))
              }}
            />
          ) : null}

          <View style={estilos.colar}>
            <Texto estilo="nota" tom="textoSuave">
              Ou cole o link do QR
            </Texto>
            <TextInput
              value={link}
              onChangeText={setLink}
              autoCapitalize="none"
              autoCorrect={false}
              inputMode="url"
              placeholder="https://seu-broto/parear#bilhete=…"
              placeholderTextColor={cores.textoFraco}
              accessibilityLabel="Link do QR"
              onSubmitEditing={() => void tenta(link)}
              style={[estilos.entrada, { color: cores.texto, backgroundColor: cores.superficie }]}
            />
            <Botao
              tipo={camera ? 'tonal' : 'principal'}
              rotulo="Entrar"
              ocupado={entrando}
              desligado={!link.trim()}
              aoTocar={() => void tenta(link)}
            />
            {erro ? (
              <Texto estilo="subtitulo" tom="erro">
                {erro}
              </Texto>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const estilos = StyleSheet.create({
  tela: { padding: LADO + ESPACO.s, gap: ESPACO.xl, flexGrow: 1, justifyContent: 'center' },
  topo: { alignItems: 'center', gap: ESPACO.s },
  passos: { borderRadius: CANTO, borderCurve: 'continuous', paddingVertical: ESPACO.xs },
  passo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ESPACO.m,
    paddingHorizontal: LADO,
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
  colar: { gap: ESPACO.s },
  entrada: { minHeight: TOQUE + 4, borderRadius: 12, paddingHorizontal: LADO, fontSize: 16 },
})
