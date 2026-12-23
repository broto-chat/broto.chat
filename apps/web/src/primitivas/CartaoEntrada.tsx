import type { ReactNode } from 'react'
import { Broto } from './Broto'
import { Jardim } from './Jardim'

export const MEDIDAS_ENTRADA = {
  largura: 460,
  raio: 20,
  padding: '26px 26px 22px',
} as const

export function TrioEntrada({
  expressao,
  olhar,
  ocupado,
  seguir,
}: {
  expressao?: string
  olhar?: string | undefined
  ocupado?: boolean
  seguir?: boolean
}) {
  return (
    <div className="trio" aria-hidden="true">
      <Broto cor="ouro" tamanho={34} expressao="heureux" />
      <Broto
        cor="bleu"
        tamanho={40}
        estado={ocupado ? 'pensando' : 'parado'}
        seguir={seguir ?? false}
        interativo
        agenteId="entrar"
        expressao={expressao}
        olhar={olhar}
      />
      <Broto cor="vert" tamanho={34} expressao="curieux" />
    </div>
  )
}

export function CartaoEntrada({
  cabecalho,
  passo,
  fora,
  semJardim,
  children,
}: {
  cabecalho: ReactNode
  passo: string
  fora?: ReactNode
  semJardim?: boolean
  children: ReactNode
}) {
  return (
    <div className="entrada">
      <div className="entrada-ceu" aria-hidden="true" />
      <div className="entrada-grama" aria-hidden="true" />
      {!semJardim && <Jardim />}
      <main className="entrada-cena">
        <div className="entrada-coluna">
          <section className="entrada-cartao" key={passo}>
            {cabecalho}
            {children}
          </section>
          {fora && <p className="entrada-nota">{fora}</p>}
        </div>
      </main>
    </div>
  )
}
