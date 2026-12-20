# 0167. Web por funções: cliente, primitivas e uma pasta por função, em PRs pequenos

- Status: aceito
- Data: 2026-12-17
- Relacionados: 0157 (estrutura de pastas como contexto), 0159 (forma do código), 0164 (efeito só
  em ganchos), 0158 (desempenho e pilotagem), 0165 (rotas do servidor por pasta)

## Contexto

O ADR 0157 desenhou a estrutura-alvo de `apps/web/src` (`funcoes/<funcao>/`, `cliente/`,
`primitivas/`, `ganchos/`) e deixou a migração para depois do ADR 0164. A web tem cerca de 200
arquivos em `telas/` e `ui/`, com 1.349 comentários e 13 arquivos na catraca de `arquivo-grande`.
Mover tudo num PR só abriria conflito com todo trabalho paralelo na web. Este ADR registra como a
migração anda, PR a PR, e as decisões que ela pediu no caminho.

## Decisão

### Ordem

Os dois primeiros passos entraram na `main` um de cada vez. A pedido do dono do projeto, o resto
(passos 2 a 4) entrou de uma vez, num PR só, em commits pequenos.

1. `cliente/`: api, store, rota e o rascunho deste aparelho.
2. `primitivas/`: o genérico de `ui/`; as peças que buscavam dado recebem por props ou vão para a
   função dona, e as catracas `ui-nao-importa-telas` e `ui-nao-importa-cliente` zeram.
3. Registro das funções na casca.
4. Em diante: funções em levas, das mais isoladas para as mais ligadas. No fim, `telas/` e `ui/`
   deixam de existir.

### Como se move um arquivo

- `git mv` e as importações ajustadas; nenhuma lógica muda. O JS gerado por cada arquivo movido,
  sem as linhas de import, é igual ao de antes (conferido pelo transpilador do Bun a cada PR). As
  exceções, quando há, estão descritas abaixo, PR a PR.
- Comentário não viaja (ADR 0157). O porquê que valia a pena está no fim deste ADR.
- `biome-ignore` viaja. Não é explicação: é a supressão que a `checagem-desligada` já conta, e só sai
  quando o código mudar. Na `sem-comentario`, o caminho novo fica com exatamente o número delas.
- A catraca das outras regras segue o arquivo: a entrada troca de chave para o caminho novo com o
  mesmo número, e o `--descer` acerta o que caiu (a `arquivo-grande` cai junto com os comentários).

### 1. `cliente/`

- `api.ts`, `store.ts`, `rota.ts`, `rascunho.ts` e `rascunhoNoAparelho.ts` foram para `cliente/`.
  O rascunho é estado deste aparelho que a store e a api apagam; não é tela.
- O cliente não conhece tela. Três tipos de resposta da API moravam nas telas que os mostram e a
  api os importava de lá; foram para `cliente/respostas.ts` (`ResultadoModelosLocais`,
  `CapacidadeLocal`, `DetalheDaExecucao`).
- A store chamava as reações do mascote (`reage`, `espiadinha`, de `ui/Broto`) a cada aviso. Ela
  passou a expor `ligaReacoes(f)`, chamado no mesmo ponto e com o mesmo aviso de antes, e quem liga
  o mascote à store é a raiz (`mascoteNoStore.ts`, chamado no `main.tsx`). O `criarEventos` lê o
  estado por `pega()`, que devolve o mesmo objeto que ele lia direto.
- A regra `ui-nao-importa-cliente` passou a apontar para `cliente/`. O import de `ui/Lista` do
  rascunho, que contava em `ui-nao-importa-telas`, passou a contar nela: o total não mudou.

### 2. `primitivas/`, `comum/` e as primeiras pastas de função

O `ui/` tinha três tipos de arquivo misturados, e cada um foi para o seu lugar:

| Para onde | O quê |
| --- | --- |
| `primitivas/` | a peça sem dado do app: `base`, `Icone`, `Escolha`, `Modal`, `Menu`, `Avisos`, `Broto`, `Gente`, `Texto`, `CartaoComPonteiro` (vinha de `telas/`), o gravador e o ditado do microfone |
| `comum/` | a peça com dado que mais de uma função usa: os cartões das mensagens (`pecas`), aprovação com a tela (`AjudaNaTela`, `TelaAoVivo`), propostas (`Gestao`), delegação, modelo do agente, o detalhe da execução, o botão de ditar e o ditado ao vivo; e as duas `comum` de `telas/` (`time.tsx`, as permissões e ações da equipe; `maquinas.tsx`) |
| `funcoes/<dona>/` | o que só uma função usa: o chat e o cartão de aprovação dele (`conversa`), as provas (`trabalho`), a gravação de reunião (`reunioes`) |
| `casca/` | o que só a casca usa: a lista lateral, os workspaces e a tela de disco cheio |

**Por que `comum/` existe.** A regra do ADR 0157 manda o que duas funções usam para cliente,
primitivas ou ganchos. Isso vale para o dado, a peça de tela e o efeito, mas não para o que é os
três ao mesmo tempo: o cartão de aprovação decide pela api, recarrega a store, mostra a tela do
agente ao vivo e aparece na Caixa e na conversa. Separar cada um em primitiva com props e montar o
dado duas vezes, uma em cada função, duplicaria a lógica de decisão (409, recarga, erro) que hoje
está num lugar só. `comum/` é esse lugar: lê o cliente, usa primitivas e ganchos, e não conhece
nenhuma função, nem a casca (regra `comum-nao-importa-funcao`). O que só uma função usa não entra
nele; quando as funções existirem, um teste confere que cada arquivo de `comum/` tem ao menos dois
donos.

**Regras de pasta.** `funcao-nao-importa-funcao` passa a barrar também a casca;
`primitiva-nao-importa-cliente-nem-funcao` barra `comum/`, `casca/`, `telas/` e `ui/`;
`cliente-nao-importa-tela` e `gancho-nao-importa-tela` barram `comum/`, `casca/`, `telas/` e
`ui/`. As catracas de `ui-nao-importa-telas` e `ui-nao-importa-cliente` zeraram. Os ajudantes puros
que só uma função usa (`diffLinhas`, `notasDaIa`, `linkMensagem`, `sugestoes`, `zip`) ficam em `ui/`
até a função deles mudar.

**Três ajustes para a primitiva não ler o cliente**, sem mudar o que aparece:

- O Broto lia da store o chapéu do agente quando não recebia `chapeu`. Agora lê de um contexto,
  `ChapeuDoAgente`, que a raiz (`App.tsx`) preenche com um gancho sobre a store: a mesma leitura,
  com a mesma assinatura da store. Sem o contexto (testes), o chapéu é `nenhum`, como com a store
  vazia.
- `Gente` usava o tipo `Membro` da api; declara só os campos que usa.
- O tipo `ConviteAberto` saiu de `telas/Entrar` para `cliente/respostas.ts`, para o gancho do
  workspace não importar tela.

**Linhas.** Os caminhos novos alongaram imports e quebraram linhas em `telas/Conversa.tsx` e
`telas/equipe/Lista.tsx`, que estão na catraca de `arquivo-grande`. Os comentários desses dois
saíram neste PR (o porquê está abaixo), e os dois ficaram menores do que eram. Pelo mesmo motivo,
o `comum` da equipe se chama `time.tsx`: com `equipe`, o import de `Lista.tsx` passava de 110
colunas.

### 3. A casca acha as funções por uma lista gerada

Função nova não edita a casca. Como no servidor (ADR 0165), cada pasta de função com tela tem um
`rota.tsx` que exporta `funcao: Funcao`, e `apps/web/src/funcoes/indice.ts` é a lista gerada
(`bun run funcoes`, `scripts/gera-funcoes.ts`), conferida no teste. Glob do Vite não serve: os
testes rodam no Bun, e a lista à mão volta a ser o arquivo comum que todo PR edita.

O contrato (`funcoes/funcao.ts`) diz, por função:

- `ids`: as funções do mapa que a pasta atende. A pasta é uma tela da casca, e os ids são as vistas
  dela (`ajustes` atende `ajustes-*` e `uso`; `caixa` atende `inicio` e `caixa`, que dividem o
  arquivo). Um teste confere que cada id do mapa tem exatamente uma pasta;
- `rotas`: padrão e tela, que recebe os parâmetros e o que a casca dá (`painelAberto`,
  `novoAgente`);
- `paginas`: o nome que a casca usa para marcar o trilho e a classe da página, por rota exata ou
  prefixo;
- `faixas`, `fundo` e `useNaCasca`: o que a função põe na casca fora da tela dela (a faixa de
  atualização e as novidades vêm de `ajustes`; o aviso de reunião, a reunião no app de computador e
  o reenvio dos trechos guardados vêm de `reunioes`).

A casca (`casca/rotas.ts`) junta as rotas e tenta primeiro as sem parâmetro: `/trabalho/agentes`
(equipe) vence `/trabalho/:aba` (trabalho) sem depender da ordem das pastas. O que nenhuma rota
pega abre a rota `/`, o Início, como antes. A página vem da rota exata, senão do prefixo mais
longo, senão é `inicio`: o mesmo resultado da cadeia de `startsWith` que havia. Faixas, fundo e
ganchos entram na ordem das pastas, que é a ordem em que já apareciam. O redirecionamento da antiga
Loja continua na casca: é dela, não de uma função.

Os `rota.tsx` apontam por enquanto para as telas em `telas/`; cada uma vem para a pasta da função
no PR dela. A fronteira das pastas passou a saber que um arquivo solto em `funcoes/` (o contrato e a
lista) não é outra função: o script passa os módulos que existem, e só o import sem arquivo é lido
como pasta.

Fica para depois: o trilho da casca (os botões da esquerda) ainda é fixo na casca.

### 4. As funções nas pastas delas, e o fim de `telas/` e `ui/`

As telas foram para `funcoes/<funcao>/` em quatro commits (novo agente, reuniões, trabalho e
biblioteca; equipe e agente; conversa e caixa; ajustes), com os ajudantes que só cada uma usa. O
que duas funções usavam desceu, sem mudar lógica, só tirado do arquivo de origem:

| O quê | De | Para | Quem usa |
| --- | --- | --- | --- |
| `NovaRotina`, `EditorHorario`, `UrlUmaVez` | `Trabalho.tsx` | `comum/NovaRotina.tsx` | trabalho, aba de rotinas do agente |
| `ComQuem` | `telas/equipe` | `comum/` | equipe, agente |
| `ComputadorAba` | `telas/agente` | `comum/` | agente, painel da conversa |
| `pedeVoce`, `naoVistos`, `entregasNovas` | `Caixa.tsx` | `comum/contagemDaCaixa.ts` | casca, caixa |
| `PerguntasDeOutroLugar`, `AcaoNaCaixa` | `Caixa.tsx` | `comum/PerguntasDeOutroLugar.tsx` | caixa, conversa |
| `parear`, `permissoesDasSecoes` | `telas/` | `comum/` | casca (entrada, busca), ajustes |
| `EscolheCor` | `equipe/Lista.tsx` | `primitivas/` | equipe, cargos |
| `IconeApp` | `Apps.tsx` | `primitivas/` | ajustes, acesso do agente |
| `Linha` | `Conta.tsx` | `primitivas/` | ajustes, aparência do agente |

O caso de catraca que estava no trecho tirado (a cor do ícone de app sem logo, o `biome-ignore` das
bolinhas de cor) foi junto, com o mesmo número; o arquivo de origem desceu o mesmo tanto.

A casca tem `App.tsx`, `Casca.tsx`, a lista lateral, a busca (⌘K), os atalhos, a faixa sem HTTPS e as
telas de antes de entrar (entrar, esqueci a senha, senha nova, parear o celular, trocar de servidor).
A raiz de `src` guarda só `main.tsx`, `mascoteNoStore.ts`, os `.css`, os `.d.ts` e a demonstração.

**Regras no fim.** `casca-nao-importa-funcao`: a casca acha as funções só pela lista gerada. As
regras `ui-nao-importa-telas` e `ui-nao-importa-cliente` saíram com as pastas, e as listas de
`naoImporta` não citam mais `telas/` nem `ui/`. Um teste (`scripts/comum.test.ts`) confere que cada
arquivo de `comum/` serve a ao menos dois donos (funções ou a casca), direto ou por outro arquivo de
`comum/` (o `tracoBusca` serve ao `DetalheExecucao`, que serve à conversa e ao agente).

## Consequências

- Ramos abertos que mexem em `api.ts`, `store.ts` ou `rota.ts` terão conflito de renome; o git acha
  o arquivo novo pelo conteúdo, mas os comentários saíram.
- Quem importa `../api` passa a importar `../cliente/api`.

## O porquê que estava nos comentários

- **Api.** No 409 de uma decisão de aprovação o pedido mudou ou já foi decidido: o cartão recarrega
  para a pessoa ver a versão nova e o texto do servidor aparece (#557, #533, #560). O 507 é disco do
  servidor cheio: a tela de bloqueio abre na hora, por um evento, sem esperar o aviso. O pedido de
  senha nova responde igual para qualquer e-mail (#717). Os modelos locais só são lidos em
  127.0.0.1 quando a tela abre (#254). Conversa que sai do painel leva o rascunho dela e o das
  threads deste aparelho (#683).
- **Store.** Estado global mínimo: conta, painel do workspace aberto e execuções em curso; o SSE
  mantém em dia e as telas que precisam de mais ouvem os avisos. A caixa é montada no servidor e
  recarrega um pouco depois de qualquer novidade dela. O aviso de reunião chega também com a janela
  aberta atrás de outras, que é como o app de computador fica. Quando cargos, permissões, limites ou
  ajustes mudam, o painel é pedido de novo para dizer o que a pessoa pode.
- **Rota.** No navegador usa o history; na demonstração (`VITE_ROTA=memoria`), num quadro isolado,
  guarda o caminho em memória, e o endereço depois do `#` abre uma tela (`demo.html#/caixa`).
- **Rascunho** (#683, spec na #682). Fica só neste aparelho, em texto puro, por conta, workspace,
  conversa e thread; nunca vai ao servidor nem a log. A lógica é pura (recebe o armazém e a hora).
  Armazém quebrado vira vazio; cheio, o rascunho só não fica guardado; os mais velhos saem depois do
  máximo. O rascunho com menos de 1 h volta sem aviso.
- **Primitivas.** A cor nunca é o único sinal: barra de uso, saúde e etiquetas dizem o estado em
  texto também; teto 0 é barra cheia. Aprovar uma ação que não volta pede segurar o botão por 1 s, e
  o erro do servidor fica no log da tela, nunca no botão. Os ícones são desenhados aqui para não
  depender de pacote, e as marcas de `marcas.ts` foram copiadas para o build não precisar baixar o
  pacote. O balão da `Escolha` fica no body para não ser cortado por quem rola. Brotos parados fora
  da vez dormem para não gastar CPU e GPU (#155); a pessoa escrevendo acorda o agente dormindo, só na
  cara (#554). O jardim da entrada sai igual no app de computador porque a ordem dos sorteios é a
  mesma, e um teste confere as medidas com o `inicio.css`. Na tela de início, a opção que ainda
  não abriu fica à vista, apagada e sem convidar ao clique. No app de computador o download sai pela
  capacidade `downloads`, que confirma com a pessoa; recusado, não insiste. O ditado guarda um pouco
  de som antes da fala para não comer a primeira palavra, e o ruído de fundo sobe devagar para fala
  longa não virar ruído. O microfone em uso pelo próprio broto não conta como chamada de outro app.
  No card com ponteiro, mouse rápido em lista não vira onda, e agente pausado não reage.
- **Comum.** O 409 na aprovação traz o pedido na versão nova (#557). Propostas já decididas não
  estão no painel: são lidas uma vez e guardadas. Assistindo a tela do agente, mouse e teclado não
  chegam à máquina (o servidor e a máquina também barram); na demonstração, a tela é de mentira. O
  passo do kit de ferramentas vai para o rodapé do detalhe (#654) e a busca de ferramentas mostra
  poucas etiquetas e um "+N" (#647). Sem saída de áudio ligada alguns navegadores não chamam o
  processador do ditado; o ganho zero evita eco.
- **Conversa.** Pedido do cofre nunca mostra o valor nem os argumentos. O Broto do agente acompanha
  o campo (#420), o texto não vai a log; dormindo, a primeira tecla abre os olhos (#554); o gesto do
  envio vence os eventos do servidor, e envio que falha vira `ops` (#579). Link para o próprio broto
  não ganha cartão de prévia. Não perder o lugar (#670): linha "Novas", o que chega longe do fim só
  conta no botão, resposta longa abre no começo e não abre de novo a cada edição. A região de status
  (#671) é uma só e fala no máximo a cada 5 s; o mesmo aviso que chega duas vezes (reconexão do SSE)
  conta uma vez. Na direta com um agente aparecem os pedidos dele de qualquer lugar. O fundo toma a
  cor da conversa (ADR 0070). Refazer só na última resposta de agente e com ninguém trabalhando ali.
- **Reuniões.** O som do sistema chega pelo `getDisplayMedia`, que exige vídeo; a página descarta o
  vídeo. Com fone, o microfone não ouve a chamada, e tirar eco só abafaria a voz. Trecho que não
  chegou ao servidor fica no IndexedDB e vai depois; reunião que acabou descarta o resto. Fora do
  app de computador, a reunião no notch não faz nada.
- **Casca.** Na lista lateral o rascunho deste aparelho aparece na prévia (#683), mas o pedido de ok
  ganha dele.
- **Equipe.** O gasto do mês contra o limite é verde, amarelo aos 80% e vermelho no limite.
- **Casca.** O número da Caixa é um só em todo o app (aprovações e revisões que pedem você); o resto
  é só um ponto. A lista de conversas fica sempre ao lado; só Ajustes e Equipe têm navegação própria.
  A faixa sem HTTPS (#460) é só para o dono e só quando o servidor avisa. Parear o celular por link
  (#1049) só mostra "Entrar como …?": a sessão nasce no botão Entrar. Bilhete do QR (#481) e token de
  senha nova (#717) vêm no hash, para nunca ir a log de servidor, proxy ou Referer.
- **Caixa.** As entregas moram na Biblioteca; a Caixa (ADR 0086) tem o que pede você no topo e o
  resto por dia. Andar pelo teclado tira o destaque do último clique. Falhas repetidas viram uma linha
  (×N), e "sem conta" agrupa por si.
- **Conversa.** O campo guarda o rascunho 400 ms depois de parar de digitar (#683). A miniatura da
  tela do agente troca a foto só depois de carregada, um pedido por vez, só visível, e nunca liga a
  tela; assumir a tela é para quem cuida do agente ou gerencia máquinas (ADR 0059). O resumo de volta
  é um pedido por workspace e por página e só marca a visita quando a resposta chega.
- **Ajustes.** A busca acha seções e ajustes de dentro delas, só do que a pessoa pode abrir. Modelos
  locais: Ollama e LM Studio descobertos só quando a tela abre; teste que falha volta a "não testado".
  A URL do webhook de rotina só existe na resposta que a cria (no banco fica o hash). Este computador
  conta a volta de versão ao servidor uma vez (#692), sem pessoa, pasta ou endereço. No Cofre,
  desmarcar o último deixa a chave sem ninguém, nunca com todos. A rotina sugerida (ADR 0069) manda o
  relatório na conversa de quem criou. Na lista de integrações, o filtro fica fora do seletor da
  store, senão a tela renderiza sem fim.
- **Reuniões.** A captura vem antes de abrir a janela: o navegador só libera o som da chamada com um
  gesto da pessoa, e abrir a janela gastaria esse gesto.
- **Biblioteca.** Os agentes recebem só um índice curto do cérebro e buscam o resto.

## Nada fora da estrutura

A regra `fora-da-estrutura` (tipo arquivo, no `broto.json`) barra arquivo fora das pastas sancionadas: na
web, só `funcoes/`, `cliente/`, `primitivas/`, `comum/`, `ganchos/`, `casca/` e `demo/`, e na raiz só
`main.tsx`, `.css` e `.d.ts`; no app de computador, só `principal/` e `preload/`. Sem ela, recriar `telas/`
ou `ui/`, ou soltar um arquivo na raiz, escapava das regras de pasta, que conferem imports entre camadas
mas não onde um arquivo nasce. `mascoteNoStore.ts` e o teste do PWA foram para `casca/`.
