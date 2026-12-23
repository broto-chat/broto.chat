import {
  CORES_DE_ICONE,
  type CorDeIcone,
  codigoDoIcone,
  FORMAS_DE_ICONE,
  type FormaDeIcone,
  type IconeLiso,
  leIcone,
  traduz,
} from '@broto/tipos'
import { type CSSProperties, type ReactNode, useState } from 'react'
import { Botao } from './base'
import { Modal } from './Modal'

export const FORMAS = {
  mascote: {
    nome: 'ui.shape.broto',
    desenho: (
      <path
        stroke="none"
        fillRule="evenodd"
        d="M18.8 12 18.95 12.61 19.14 13.26 19.28 13.95 19.31 14.66 19.2 15.36 18.93 16 18.51 16.56 17.96 17 17.33 17.33 16.66 17.56 16 17.72 15.4 17.88 14.95 18.32 14.48 18.82 13.95 19.28 13.35 19.66 12.69 19.92 12 20 11.31 19.92 10.65 19.66 10.05 19.28 9.52 18.82 9.05 18.32 8.6 17.88 8 17.72 7.34 17.56 6.67 17.33 6.04 17 5.49 16.56 5.07 16 4.8 15.36 4.69 14.66 4.72 13.95 4.86 13.26 5.05 12.61 5.21 12 5.05 11.39 4.86 10.74 4.72 10.05 4.69 9.34 4.8 8.64 5.07 8 5.49 7.44 6.04 7 6.67 6.67 7.34 6.44 8 6.28 8.6 6.12 9.05 5.68 9.52 5.18 10.05 4.72 10.65 4.34 11.31 4.08 12 4 12.69 4.08 13.35 4.34 13.95 4.72 14.48 5.18 14.95 5.68 15.4 6.12 16 6.28 16.66 6.44 17.33 6.67 17.96 7 18.51 7.44 18.93 8 19.2 8.64 19.31 9.34 19.28 10.05 19.14 10.74 18.95 11.39ZM9.09 10.49a1.13 1.13 0 0 1 2.26 0v2.42a1.13 1.13 0 0 1 -2.26 0ZM12.64 10.49a1.13 1.13 0 0 1 2.26 0v2.42a1.13 1.13 0 0 1 -2.26 0Z"
      />
    ),
  },
  folha: {
    nome: 'ui.shape.leaf',
    desenho: <path d="M18.5 5.5C10 5.5 5.5 9.5 5.5 15c0 1.5.5 2.8 1 3.5 6.5 0 12-4.5 12-13Z" />,
  },
  circulo: { nome: 'ui.shape.circle', desenho: <circle cx="12" cy="12" r="6.5" /> },
  quadrado: { nome: 'ui.shape.square', desenho: <rect x="6" y="6" width="12" height="12" rx="3" /> },
  triangulo: { nome: 'ui.shape.triangle', desenho: <path d="M12 5.5 19 17.5H5Z" /> },
  losango: { nome: 'ui.shape.diamond', desenho: <path d="M12 4.5 19 12l-7 7.5L5 12Z" /> },
  hexagono: { nome: 'ui.shape.hexagon', desenho: <path d="M12 4.5 18.5 8.25v7.5L12 19.5l-6.5-3.75v-7.5Z" /> },
  estrela: {
    nome: 'ui.shape.star',
    desenho: (
      <path d="M12 5.5 13.76 10.07 18.66 10.34 14.85 13.43 16.11 18.16 12 15.5 7.89 18.16 9.15 13.43 5.34 10.34 10.24 10.07Z" />
    ),
  },
  coracao: {
    nome: 'ui.shape.heart',
    desenho: (
      <path d="M12 18.5C6 14.5 5 11.5 5 9.5c0-2.2 1.7-3.75 3.75-3.75 1.35 0 2.55.75 3.25 1.85.7-1.1 1.9-1.85 3.25-1.85C17.3 5.75 19 7.3 19 9.5c0 2-1 5-7 9Z" />
    ),
  },
  gota: {
    nome: 'ui.shape.drop',
    desenho: <path d="M12 5s5.5 5.6 5.5 9a5.5 5.5 0 0 1-11 0C6.5 10.6 12 5 12 5Z" />,
  },
  lua: {
    nome: 'ui.shape.moon',
    desenho: <path d="M15.5 18.06A7 7 0 1 1 15.5 5.94a6.5 6.5 0 0 0 0 12.12Z" />,
  },
  raio: { nome: 'ui.shape.bolt', desenho: <path d="M13 4.5 6.5 13h5l-1 6.5 7-9h-5Z" /> },
  flor: {
    nome: 'ui.shape.flower',
    desenho: (
      <>
        <circle cx="12" cy="8.5" r="3" />
        <circle cx="15.5" cy="12" r="3" />
        <circle cx="12" cy="15.5" r="3" />
        <circle cx="8.5" cy="12" r="3" />
        <circle cx="12" cy="12" r="2.5" />
      </>
    ),
  },
  sol: {
    nome: 'ui.shape.sun',
    desenho: (
      <>
        <circle cx="12" cy="12" r="3.4" />
        <path
          fill="none"
          strokeWidth="2"
          strokeLinecap="round"
          d="M17.5 12h2M15.9 15.9l1.4 1.4M12 17.5v2M8.1 15.9l-1.4 1.4M6.5 12h-2M8.1 8.1 6.7 6.7M12 6.5v-2M15.9 8.1l1.4-1.4"
        />
      </>
    ),
  },
  nuvem: {
    nome: 'ui.shape.cloud',
    desenho: <path d="M7.5 17.5a3.5 3.5 0 0 1-.3-7 5 5 0 0 1 9.4-.9 4 4 0 0 1-.1 7.9Z" />,
  },
} satisfies Record<FormaDeIcone, { nome: string; desenho: ReactNode }>

export type Forma = FormaDeIcone

export const CORES = {
  vert: 'ui.color.vert',
  bleu: 'ui.color.bleu',
  turquoise: 'ui.color.turquoise',
  violet: 'ui.color.violet',
  rose: 'ui.color.rose',
  rouge: 'ui.color.rouge',
  orange: 'ui.color.orange',
  ambre: 'ui.color.ambre',
  ouro: 'ui.color.ouro',
  brun: 'ui.color.brun',
  gris: 'ui.color.gris',
  encre: 'ui.color.encre',
} satisfies Record<CorDeIcone, string>

export type CorPerfil = CorDeIcone
export type Perfil = IconeLiso

export const PERFIL_PADRAO: Perfil = { forma: 'mascote', cor: 'ouro' }

export const codigoDoPerfil = codigoDoIcone
export const lePerfil = leIcone

export function IconePerfil({
  forma,
  cor,
  tamanho = 32,
  className,
}: Perfil & { tamanho?: number; className?: string }) {
  return (
    <svg
      className={`icone-perfil ${className ?? ''}`}
      viewBox="0 0 24 24"
      width={tamanho}
      height={tamanho}
      aria-hidden="true"
      style={{ '--cor-perfil': `var(--agente-${cor})` } as CSSProperties}
    >
      <rect className="icone-perfil-fundo" width="24" height="24" />
      <g
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        transform="translate(12 12) scale(.82) translate(-12 -12)"
      >
        {FORMAS[forma].desenho}
      </g>
    </svg>
  )
}

export function EscolheIcone({
  titulo,
  atual,
  formas = FORMAS_DE_ICONE,
  fecha,
  salva,
}: {
  titulo: string
  atual: Perfil
  formas?: readonly FormaDeIcone[]
  fecha: () => void
  salva: (p: Perfil) => void
}) {
  const [perfil, setPerfil] = useState(atual)
  return (
    <Modal
      titulo={titulo}
      fecha={fecha}
      rodape={
        <>
          <Botao tipo="fantasma" onClick={fecha}>
            {traduz('ui.modal.cancel')}
          </Botao>
          <Botao tipo="principal" onClick={() => salva(perfil)}>
            {traduz('ui.profile.use')}
          </Botao>
        </>
      }
    >
      <div className="escolha-perfil">
        <div className="escolha-perfil-vista">
          <IconePerfil {...perfil} tamanho={56} />
          <span className="item-sub">
            {traduz(FORMAS[perfil.forma].nome)} {traduz(CORES[perfil.cor]).toLowerCase()}
          </span>
        </div>
        <fieldset className="escolha-formas">
          <legend className="so-leitor">{traduz('ui.profile.shape')}</legend>
          {formas.map((forma) => (
            <button
              key={forma}
              type="button"
              aria-pressed={perfil.forma === forma}
              aria-label={traduz(FORMAS[forma].nome)}
              title={traduz(FORMAS[forma].nome)}
              className={`escolha-forma ${perfil.forma === forma ? 'marcada' : ''}`}
              onClick={() => setPerfil({ ...perfil, forma })}
            >
              <IconePerfil forma={forma} cor={perfil.cor} />
            </button>
          ))}
        </fieldset>
        <fieldset className="escolha-cor">
          <legend className="so-leitor">{traduz('ui.color.label')}</legend>
          {CORES_DE_ICONE.map((cor) => (
            <button
              key={cor}
              type="button"
              aria-pressed={perfil.cor === cor}
              aria-label={traduz(CORES[cor])}
              title={traduz(CORES[cor])}
              className={`amostra-cor ${perfil.cor === cor ? 'marcada' : ''}`}
              style={{ '--cor': `var(--agente-${cor})` } as CSSProperties}
              onClick={() => setPerfil({ ...perfil, cor })}
            />
          ))}
        </fieldset>
      </div>
    </Modal>
  )
}
