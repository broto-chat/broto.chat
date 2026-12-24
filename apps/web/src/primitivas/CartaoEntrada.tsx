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
  grande,
}: {
  expressao?: string
  olhar?: string | undefined
  ocupado?: boolean
  seguir?: boolean
  grande?: boolean
}) {
  return (
    <div className="trio" aria-hidden="true">
      <Broto cor={grande ? 'bleu' : 'ouro'} tamanho={grande ? 56 : 34} expressao="heureux" />
      <Broto
        cor={grande ? 'ouro' : 'bleu'}
        tamanho={grande ? 72 : 40}
        estado={ocupado ? 'thinking' : 'idle'}
        seguir={seguir ?? false}
        interativo
        agenteId="entrar"
        expressao={expressao}
        olhar={olhar}
      />
      <Broto cor={grande ? 'violet' : 'vert'} tamanho={grande ? 56 : 34} expressao="curieux" />
    </div>
  )
}

export function CartaoEntrada({
  cabecalho,
  passo,
  fora,
  semJardim,
  simples,
  children,
}: {
  cabecalho: ReactNode
  passo: string
  fora?: ReactNode
  semJardim?: boolean
  simples?: boolean
  children: ReactNode
}) {
  return (
    <div className={simples ? 'entrada entrada-simples' : 'entrada'}>
      <div className="entrada-ceu" aria-hidden="true" />
      <div className="entrada-grama" aria-hidden="true" />
      {!semJardim && !simples && <Jardim />}
      <main className="entrada-cena">
        <div className="entrada-coluna">
          <section className="entrada-cartao" key={passo}>
            {cabecalho}
            {children}
          </section>
          {fora && <div className="entrada-nota">{fora}</div>}
        </div>
      </main>
    </div>
  )
}
