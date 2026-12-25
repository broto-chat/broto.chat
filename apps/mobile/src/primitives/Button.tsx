import type { ReactNode } from 'react'
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native'
import { ESPACO, TOQUE } from './rhythm'
import { Texto } from './TextBlock'
import { type Cores, useCores } from './theme'

type Tipo = 'principal' | 'tonal' | 'contorno' | 'destrutivo'

const COR: Record<Tipo, { fundo: keyof Cores | null; tinta: keyof Cores; borda?: keyof Cores }> = {
  principal: { fundo: 'principal', tinta: 'sobrePrincipal' },
  tonal: { fundo: 'elevada', tinta: 'texto' },
  contorno: { fundo: null, tinta: 'texto', borda: 'linhaCampo' },
  destrutivo: { fundo: 'elevada', tinta: 'erro' },
}

export function Botao({
  rotulo,
  aoTocar,
  tipo = 'principal',
  ocupado,
  desligado,
  icone,
  flex,
}: {
  rotulo: string
  aoTocar: () => void
  tipo?: Tipo
  ocupado?: boolean
  desligado?: boolean
  icone?: ReactNode
  flex?: boolean
}) {
  const cores = useCores()
  const c = COR[tipo]
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      accessibilityState={{ disabled: !!desligado, busy: !!ocupado }}
      disabled={desligado || ocupado}
      onPress={aoTocar}
      style={({ pressed }) => [
        estilos.botao,
        flex && { flex: 1 },
        {
          backgroundColor: c.fundo ? cores[c.fundo] : 'transparent',
          borderColor: c.borda ? cores[c.borda] : 'transparent',
          borderWidth: c.borda ? 1 : 0,
          opacity: desligado ? 0.4 : pressed ? 0.75 : 1,
        },
      ]}
    >
      {ocupado ? <ActivityIndicator color={cores[c.tinta]} /> : icone}
      {ocupado ? null : (
        <Texto estilo="destaque" tom={c.tinta}>
          {rotulo}
        </Texto>
      )}
    </Pressable>
  )
}

const estilos = StyleSheet.create({
  botao: {
    minHeight: Math.max(TOQUE, 50),
    borderRadius: 14,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: ESPACO.s,
    paddingHorizontal: ESPACO.l,
  },
})
