import type { ReactNode } from 'react'
import { Broto } from './Broto'
import { Garden } from './Garden'

export const INPUT_MEASURES = {
  largura: 460,
  raio: 20,
  padding: '26px 26px 22px',
} as const

export function TrioInput({
  expression,
  look,
  busy,
  follow,
  large,
}: {
  expression?: string
  look?: string | undefined
  busy?: boolean
  follow?: boolean
  large?: boolean
}) {
  return (
    <div className="trio" aria-hidden="true">
      <Broto color={large ? 'bleu' : 'ouro'} size={large ? 56 : 34} expression="heureux" />
      <Broto
        color={large ? 'ouro' : 'bleu'}
        size={large ? 72 : 40}
        state={busy ? 'thinking' : 'idle'}
        follow={follow ?? false}
        interactive
        agentId="entrar"
        expression={expression}
        look={look}
      />
      <Broto color={large ? 'violet' : 'vert'} size={large ? 56 : 34} expression="curieux" />
    </div>
  )
}

export function InputCard({
  header,
  step,
  outside,
  withoutGarden,
  simple,
  children,
}: {
  header: ReactNode
  step: string
  outside?: ReactNode
  withoutGarden?: boolean
  simple?: boolean
  children: ReactNode
}) {
  return (
    <div className={simple ? 'entrada entrada-simples' : 'entrada'}>
      <div className="entrada-ceu" aria-hidden="true" />
      <div className="entrada-grama" aria-hidden="true" />
      {!withoutGarden && !simple && <Garden />}
      <main className="entrada-cena">
        <div className="entrada-coluna">
          <section className="entrada-cartao" key={step}>
            {header}
            {children}
          </section>
          {outside && <div className="entrada-nota">{outside}</div>}
        </div>
      </main>
    </div>
  )
}
