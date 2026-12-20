# App de celular

O app nativo do broto fica em `apps/mobile` (Expo e expo-router). A decisão está no ADR 0112.

## Rodar

```bash
bun install
cd apps/mobile
bunx expo start          # abre no Expo Go ou num build de desenvolvimento
bunx expo start --web    # a mesma interface no navegador, para olhar rápido
```

Para entrar: no computador, Ajustes › Sua conta › Parear celular mostra um QR. No app, leia o QR com a câmera ou cole o link. O servidor precisa estar num endereço que o celular alcance (https, ou http na rede de casa).

## Entrar e a sessão

- O QR leva o endereço do broto e um bilhete de uso único no fragmento (`https://broto.exemplo.com/parear#bilhete=pc_...`). O app separa os dois e troca o bilhete pela sessão do app, que vai no cabeçalho de cada pedido.
- http só vale em casa: `localhost`, `127.0.0.1`, nomes `.local` e as redes 10, 192.168 e 172.16 a 172.31 (para testar o servidor do Mac). Link recusado diz o porquê: endereço sem HTTPS fora de casa (VPS sem domínio), o endereço do broto colado no lugar do link, ou QR vencido.
- A sessão fica no cofre do aparelho (Keychain no iPhone, Keystore no Android); só no navegador vai para o `localStorage`.
- Ao abrir, o app volta a sessão guardada. Sem rede, a sessão fica e a tela mostra o que der; os avisos ao vivo tentam de novo. Se o servidor recusa a sessão (401) ou a conta não tem mais pessoa, o app sai e apaga a sessão.
- Provas em `src/lib/link.test.ts` e `src/lib/sessao.test.ts`.

## Ao vivo

- Os avisos do servidor chegam pelo mesmo fluxo da web, com a sessão no cabeçalho. Caiu, volta sozinho, esperando 1 s e dobrando até 30 s; ao voltar, relê o painel, porque o que passou enquanto estava fora não vem de novo. Aviso que não é JSON não muda nada.
- Na conversa, só anima o que chega depois de abrir; o histórico aparece de uma vez. A Caixa relê quando um pedido chega ou é decidido em outro lugar.
- A tela do computador do agente é só para assistir: uma foto nova a cada dois segundos.

## Design

As telas usam só o kit de `src/ui` (ADR 0114 e 0115): `Texto` com a escala do sistema, o ritmo de `ritmo.ts`, `TituloGrande` e `BarraDoTitulo`, `LinhaDeConversa`, `RostoComSelo`, `BotaoRedondo`, `Vidro`, `Pressionavel`, `Secao` e `LinhaAgrupada`, `Botao`, `Vazio` e `EsqueletoDeLista`. Número de tamanho ou espaço solto numa tela é sinal de que falta uma peça no kit.

## Testes

`bun test apps/mobile` roda as partes puras (link do QR, avisos no estado). `bun run typecheck` inclui o app.

## O que já tem

- Entrar pelo QR, com a sessão no cofre do aparelho.
- Conversas, com não lidas e o que chegou por último.
- O chat com cada agente ou canal, ao vivo.
- Caixa: o que pede você, com Recusar e Aprovar na lista (segurar para o que não volta atrás), e as novidades.
- Avisos no celular: pedidos de ok, menções, falhas e entregas, com toque que abre a conversa ou a Caixa.
- Agentes: o time com o estado de cada um, o perfil com os trabalhos recentes, conversar e ver a tela do computador.
- Tarefas: o quadro em lista (para revisar, fazendo, a fazer, feitas), com plano, provas e comentários; aprovar a revisão e pedir para o agente começar.
- Ajustes: quem entrou, o time e sair deste celular.
- O Broto de cada agente igual ao do desktop: cor, expressão, chapéu, reações aos avisos e à digitação, gestos de quando está à toa, toque e carinho.

## Broto

O desenho é o mesmo motor do repositório do mascote, copiado em `packages/mascote` (ADR 0116). Mudou o mascote, traga a cópia e confira:

```bash
bun scripts/traz-mascote.ts ../broto-chat-mascot
bun scripts/confere-mascote.ts ../broto-chat-mascot --sem-build
```

Sem a pasta, os dois usam `MASCOT_DIR`; o `confere-mascote` sem pasta nem `MASCOT_DIR` clona o repositório do mascote (precisa de rede). O `traz-mascote` troca a pasta inteira pelos `src/motor/*.ts` do mascote que não são teste. `--sem-build` pula a conferência do `broto-pet.js`, que precisa de pnpm.

`ui/Broto.tsx` desenha os quadros com react-native-svg; `BrotoDoAgente` leva a aparência do agente. As reações saem de `lib/brotoVivo.ts`, com o mesmo comportamento da web (`@broto/mascote/comportamento`).

- Três toques em 1 s num Broto de agente e ele fica bravo (com humor), como na web.
- O primeiro Broto grande (40 ou mais) e interativo da sessão olha a sala ao abrir.
- Agente dormindo que a pessoa acorda ao escrever fica de olhos abertos enquanto ela digita e mais 15 s, e volta a dormir sozinho.
- Quando alguém faz algo, até dois Brotos de outros agentes na tela dão uma espiadinha.
- O mesmo Broto em vários lugares: cada um se registra no reator e no agendador do agente.

## Avisos

O aviso precisa do projeto do EAS: rode `bunx eas init` dentro de `apps/mobile` uma vez (cria o projeto e grava o `projectId`). Sem ele, o app funciona sem aviso.

## Lojas

Publicar pede a conta de desenvolvedor da Apple (App Store) e a do Google Play. Os identificadores são `chat.broto.app` nos dois.
