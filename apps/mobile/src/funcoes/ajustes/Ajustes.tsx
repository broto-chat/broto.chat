import Constants from 'expo-constants'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useEstado } from '@/cliente/estado'
import { sai } from '@/cliente/sessao'
import { LinhaAgrupada, Secao } from '@/primitivas/Agrupado'
import { Broto } from '@/primitivas/Broto'
import { ESPACO, LADO } from '@/primitivas/ritmo'
import { Texto } from '@/primitivas/Texto'
import { useAgrupado } from '@/primitivas/tema'

export default function Ajustes() {
  const agrupado = useAgrupado()
  const pessoa = useEstado((e) => e.pessoa)
  const time = useEstado((e) => e.nomeDoTime)
  const base = useEstado((e) => e.cliente?.base ?? '')
  const aoVivo = useEstado((e) => e.aoVivo)
  return (
    <ScrollView
      style={{ backgroundColor: agrupado.pagina }}
      contentContainerStyle={estilos.tela}
      contentInsetAdjustmentBehavior="automatic"
      alwaysBounceVertical={false}
    >
      <View style={estilos.eu}>
        <View style={[estilos.foto, { backgroundColor: agrupado.cartao }]}>
          <Texto estilo="titulo1" tom="textoSuave">
            {(pessoa?.nome ?? '?').slice(0, 1).toUpperCase()}
          </Texto>
        </View>
        <Texto estilo="titulo3">{pessoa?.nome}</Texto>
        <Texto estilo="subtitulo" tom="textoSuave">
          {pessoa?.email}
        </Texto>
      </View>
      <Secao titulo="Time">
        <LinhaAgrupada rotulo="Nome" valor={time} />
        <LinhaAgrupada rotulo="Servidor" valor={base.replace(/^https?:\/\//, '')} />
        <LinhaAgrupada rotulo="Ao vivo" valor={aoVivo ? 'Conectado' : 'Reconectando'} />
      </Secao>
      <Secao rodape="Sair apaga a sessão deste celular. Os outros aparelhos continuam como estão.">
        <LinhaAgrupada rotulo="Sair deste celular" destrutiva aoTocar={() => void sai()} />
      </Secao>
      <View style={estilos.sobre}>
        <Broto tamanho={40} interativo />
        <Texto estilo="nota" tom="textoFraco">
          broto {Constants.expoConfig?.version ?? ''}
        </Texto>
      </View>
    </ScrollView>
  )
}

const estilos = StyleSheet.create({
  tela: { padding: LADO, gap: ESPACO.xl, paddingTop: ESPACO.xl },
  eu: { alignItems: 'center', gap: 2 },
  foto: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: ESPACO.s,
  },
  sobre: { alignItems: 'center', gap: ESPACO.xs, paddingTop: ESPACO.l },
})
