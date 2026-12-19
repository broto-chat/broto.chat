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

## Consequências

- A catraca de `sem-useeffect` ficou vazia, e a mensagem da regra aponta a pasta do celular.
- A conversa, o agente e a Caixa seguem pedindo o mesmo ao servidor nos mesmos momentos; a resposta que
  chega depois de sair da tela do chapéu não é usada, como antes.
