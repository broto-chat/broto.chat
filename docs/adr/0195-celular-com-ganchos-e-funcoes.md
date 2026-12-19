# 0195. App de celular com ganchos próprios e pastas por função

- Status: aceito
- Data: 2026-12-19
- Relacionados: 0164 (efeito só em ganchos), 0157 e 0167 (estrutura de pastas e web por funções), 0112 a
  0116 (app de celular)

## Contexto

O ADR 0164 tirou o `useEffect` da web e deixou o app de celular (`apps/mobile`, Expo e React Native) na
catraca, com 18 usos em 9 arquivos: ele não pode importar os ganchos da web (fronteiras) e não tinha
pasta de ganchos. O celular também não seguia a estrutura do ADR 0157: telas em `app/`, peças em
`ui/` e o resto em `lib/`, sem regra de pasta. Quem copia o celular copiava o padrão antigo (#745).

## Decisão

### Ganchos próprios

Efeito no celular só em `apps/mobile/src/ganchos/`, com o mesmo desenho da web: ganchos nomeados pelo
que fazem, que guardam a função mais nova (`useEffectEvent`) e recebem só as chaves que recomeçam o
trabalho; a parte que roda isolada (`comecaCarga`, `comecaIntervalo`, `comecaDepois`, `comecaPulso`,
`entraNosQuadros`) é testada sozinha, e um teste de render confere que nada roda durante o render.
`useAoMontar` e `useSincroniza` ficam em `ganchos/interno.ts`, barrados de fora pela regra
`gancho-generico-so-em-ganchos`, que passou a valer para o celular.

| Antes | Gancho |
| --- | --- |
| Carregar do servidor (Caixa ao mudar as aprovações, trabalhos do agente, fotos do chapéu) | `useCarrega`, `useFotosDoChapeu` |
| Foto da tela do agente a cada 2 s | `useIntervalo` (com largada imediata e chaves) |
| Raiz: começar a sessão, esconder a abertura, ouvir o toque nos avisos | `useComecaOApp`, `useEscondeAAbertura`, `useToquesDosAvisos` |
| Abrir a conversa e soltar a digitação do Broto | `useAoAbrirConversa`, `useDigitacao` |
| Pulso do esqueleto, mola do botão de enviar, entrada do menu | `usePulso`, `useMolaAte`, `useTransicaoAte` |
| Mascote: relógio por quadro, configuração, reações, gestos, olhar a sala, reação pedida | `useQuadrosDoMascote`, `useConfiguracaoDoMascote`, `useReacoesDoMascote`, `useGestosDoMascote`, `useDepois`, `useReacaoPedida` |

- O laço por quadro do mascote saiu de `ui/Broto.tsx` para `ganchos/quadros.quente.ts`: o sufixo põe o
  arquivo na regra `alocacao-no-quadro`, e a exceção da `remendo-de-ordem` (o `requestAnimationFrame`
  legítimo) passou a apontar para ele. Quem entra e sai do laço é o gancho, num arquivo sem o sufixo.
- `lib/chapeus.ts` ficou só com a busca (`fotosDoChapeu`); o estado do chapéu na tela é do gancho.
- Os testes rodam todos num processo do `bun test`, e o primeiro `mock.module('react-native')` fixa
  quais nomes o módulo exporta; os seguintes só trocam os valores. Por isso todo mock de `react-native`
  nos testes do celular declara as mesmas chaves (`Platform`, `AppState`, `Animated`), senão o teste
  quebra conforme a ordem dos arquivos.
- Os testes de render usam `react-dom/server`, que já era dependência do celular; entrou só o
  `@types/react-dom` de desenvolvimento, na mesma versão da web.

### Pastas por função

O celular segue as pastas da web (ADR 0167), com os mesmos nomes, em PRs pequenos, por `git mv` sem
mudar lógica.

1. `cliente/`: o que fala com o servidor ou guarda estado durável (`api`, `estado`, `sessao`, `cofre`,
   `aoVivo`, `avisos`, `chapeus`, `link` do pareamento e `rotaDoAviso`), com os testes.
2. `primitivas/`: todo o `ui/`, que já era peça sem dado (`Botao`, `Texto`, `Vidro`, `Pressionavel`,
   `tema`, `escala`, `ritmo`, o Broto e companhia). Dois ajustes, como na web, para a primitiva não ler o
   cliente, sem mudar o que aparece:
   - O estado vivo do mascote (reator, agendador, acordados, espiadinha) foi para
     `primitivas/brotoVivo.ts`. A parte que lia o estado (os eventos do mascote a cada aviso) foi para
     `casca/mascoteNoEstado.ts`: a sessão expõe `ligaReacoes(f)`, chamado no mesmo ponto e com o mesmo
     aviso de antes, e a raiz liga os dois ao carregar.
   - O Broto pega a busca das fotos do chapéu de um contexto, `FotosDoChapeu`, que a raiz preenche com
     `fotosDoChapeu` do cliente. Sem o contexto (testes), não há foto, como sem servidor.
   - Os ganchos do mascote recebem o reator e o agendador por parâmetro, como na web, para o gancho não
     importar primitiva.
3. `funcoes/<funcao>/`: uma pasta por tela (`inicio`, `caixa`, `conversa`, `agentes`, `agente`,
   `tarefas`, `tarefa`, `tela`, `ajustes`, `entrar`, `menu`), com o que só ela usa (o `agrupa` da
   conversa). O expo-router acha as telas pelos arquivos de `app/`, então `app/` fica, só com rotas
   finas: cada uma reexporta a tela da sua função (`export { default } from '@/funcoes/caixa/Caixa'`).
4. `casca/`: a raiz (`Raiz.tsx`, que era o `_layout`: a pilha de telas, a abertura, a sessão, os toques
   nos avisos e o contexto das fotos do chapéu) e a ligação do mascote ao estado. O `_layout` de
   `app/` reexporta a raiz.

Não houve `comum/`: nenhuma peça com dado é usada por mais de uma tela. Quando houver, ela vai para lá,
como na web.

### Regras

- As regras de pasta do ADR 0157 valem para o celular em `REGRAS_DE_PASTA`, com o sufixo
  `-no-celular`: função não importa função, a casca nem `app/`; primitiva não importa cliente, função,
  `comum/`, casca nem `app/`; cliente e ganchos não importam tela; `comum/` não importa função; a
  casca não importa função. A regra nova `rota-so-importa-funcao-e-casca` barra `app/` de importar
  cliente, primitivas, `comum/` e ganchos, e o teste `scripts/rotas-do-celular.test.ts` confere que
  cada rota é uma linha que reexporta a sua função (`index` é o `inicio`) e que o `_layout` reexporta a
  casca. Catracas vazias.
- O celular importa pelo atalho `@/` (`tsconfig`), que a fronteira das pastas não lia: só seguia import
  relativo. Ela passou a resolver o atalho pelo app (`ATALHOS_DE_IMPORT`).
- A regra `fora-da-estrutura` cobre `apps/mobile/src`: só `app/`, `funcoes/`, `cliente/`,
  `primitivas/`, `comum/`, `ganchos/` e `casca/`. O que o Expo exige na raiz do app (`expo-env.d.ts`,
  `app.config.ts`) fica fora de `src` e da regra.

## Consequências

- A catraca de `sem-useeffect` ficou vazia, e a mensagem da regra aponta a pasta do celular.
- A conversa, o agente e a Caixa seguem pedindo o mesmo ao servidor nos mesmos momentos; a resposta que
  chega depois de sair da tela do chapéu não é usada, como antes.
