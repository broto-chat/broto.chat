# O produto e o sistema de design

> Nota de renome (10/12/2026, #41): o agente principal do produto, antes chamado Lia, passou a se chamar Seiva, para não confundir com a Lia da equipe de desenvolvimento. O histórico abaixo foi mantido como estava.

Resumo das decisões de produto tiradas das referências (chat de equipe, Gerenciador Local, Construct; ver
[pesquisa/concorrentes.md](pesquisa/concorrentes.md)).

## Princípios

1. **Agentes são colegas, não configurações.** Cada um tem nome, cor, cargo e uma conversa
   direta, como uma pessoa do time. Configurar é uma aba do perfil, não uma tela à parte.
2. **O que precisa de você vem primeiro.** Aprovações e perguntas aparecem no topo da lista e no
   início; nada mais disputa a atenção.
3. **Mostrar o trabalho sem poluir.** A resposta vem limpa; os passos ficam em "Como fiz",
   fechado por padrão.
4. **Local primeiro.** Um comando sobe tudo; os dados ficam numa pasta; funciona sem chave
   (modo demonstração) e com Ollama sem nuvem.
5. **Minimalismo com cor de papel.** A cor diz o estado; o resto é neutro (grafite).
6. **Nunca afirmar o que não se sabe.** No rastro, se o servidor não sabe quem iniciou a ação, ela fica `nao_registrado`; nunca vira "pessoa". O iniciador "meta" ainda não é preenchido, porque nenhum evento de meta registra o rastro hoje.

## Como os agentes trabalham sozinhos

O broto.chat segue as premissas de agentes sempre ligados, para qualquer provedor (ver
[pesquisa/agentes-sempre-ligados.md](pesquisa/agentes-sempre-ligados.md)):

- **Tudo que acorda um agente passa pela caixa de entrada dele**, sem repetir e em lote; um
  trabalho por agente de cada vez (ADR 0017).
- **O contexto fica barato**: sistema estável no cache, memória e cérebro como índice, o resto
  sob demanda (ADR 0018).
- **Autonomia de verdade sem liberar tudo**: o modo automático tem um verificador que barra o
  perigoso, e o agente procura outro caminho (ADR 0018).
- **Trabalho longo atravessa sessões** com plano, diário e item feito só depois de conferido
  (ADR 0018).
- **Rotina sem novidade não fala nada.**
- **Escopo da Conversa**: cada conversa mostra o que o agente pode e não pode mexer nela, com o
  motivo (desligado no agente, tirado nesta conversa, escopo ilegível). A conversa só reduz o
  acesso que o agente já tem; ampliar passa pelo cartão de aprovação e nunca vai além do acesso
  do agente. Quem reduziu pode desfazer pela tela por 10 segundos. Se as reduções não puderem ser
  lidas, vale o mais restrito: nenhum grupo; acesso inválido guardado num grupo vale nenhum.

## Cores por papel

| Papel | Uso | Nunca para |
|---|---|---|
| `atencao` (ouro, cor do Broto) | precisa de você, o próprio Broto | botões comuns, destaques decorativos |
| `principal` (claro no escuro) | botão principal, enviar, permitir | estado |
| `acento` (azul) | o que você escreveu (sua bolha), seleção, links | estado |
| `aoVivo` (azul) | trabalhando agora, menções | concluído |
| `pronto` (verde) | concluído, aprovado | |
| `risco` (laranja) | ação arriscada à espera | erro |
| `erro` (vermelho) | falhou, recusado | aviso |
| `ia` (violeta) | modelo, cérebro do agente | |
| `agendado` (ciano) | rotinas e retornos | |

Os valores ficam em `packages/tokens`, com tema escuro (padrão) e claro. A fonte da verdade é
`src/index.ts`; `tokens.css` repete os mesmos valores como variáveis CSS, e um teste confere os dois.

- **Grafite faz quase tudo**: `moldura` é a borda mais escura em volta, `fundo` e `superficie` são o
  cartão do conteúdo, e as bolhas ficam por cima. O azul (`acento`) é o que você escreve e escolhe;
  o ouro é do Broto e do que precisa de você.
- **Linhas**: `linha` é a dos divisores, sempre mais leve; `linhaCampo` é a borda de campo, seleção e
  caixa de marcar, e passa 3:1 em todos os fundos.
- **Cor do Broto** (`broto`): a do mascote e do logo, igual nos dois temas.
- **Cores de agente**: as 13 do mascote, na ordem dele (`coresDoBroto`, igual a `src/motor/cores.ts`
  do repositório do mascote). Para cada uma há três tons: `corBroto`, o corpo do Broto, igual ao do
  mascote; `corAgente`, a cor suave de avatar, cartão, ponto e chip de setor ou cargo; e
  `coresDeNome`, a cor do nome do agente na conversa. No escuro o nome usa a própria cor do Broto; no
  claro, um tom mais escuro da mesma cor, que passa 4,5:1 em todos os fundos (como o texto de
  `atencao` no claro).
- **Notch do Mac** (`notch`): sempre preto como o hardware, nos dois temas, e só o notch usa essas
  cores (ADR 0039).
- **Cor do workspace** (`coresDoWorkspace`, `acentoDoTema`): ver ADR 0066.

## Estrutura

A estrutura tem layout e jeito de uso conhecidos, com código e identidade nossos (ver ADR 0026, que substitui o 0009). A cara é própria: papel quente, a mensagem da pessoa em destaque e o acento só para foco:

- **Moldura**: fundo mais escuro em volta de tudo. Em cima, a **barra de abas**: recolher a
  lista (⌘B), uma aba por conversa aberta (Broto, nome · função), + para abrir outra (⌘K); à
  direita, o **cérebro do agente** (modelo e esforço, trocados ali) e o painel (⌘.).
- **Trilho de páginas** (esquerda), cada ícone com o nome embaixo: Conversas, Início, Caixa,
  Trabalho, Equipe e Biblioteca; abaixo, os Brotos dos agentes trabalhando agora (âmbar quando
  esperam você), e embaixo Ajustes e o Broto do time (estado do time e a conta). Uso fica em
  Ajustes › IA e uso. As abas de cima são só de conversas.
- **Um número só** para "precisa de você" (aprovações e revisões abertas): o mesmo no selo da
  Caixa, no Início, no menu do time e no filtro da Caixa. O resto é só um ponto de novidade.
- **Uma página, um cabeçalho**: título, a frase da página e as ações à direita; abas logo abaixo
  (Trabalho, Biblioteca, Loja, perfil do agente). A mesma coluna em todas as páginas.
- **Cartões neutros**: o estado vai num selo com ícone; o âmbar é só do que espera você, e o verde
  some do que só deu certo.
- **Cartão** com cantos arredondados, e dentro dele:
  - **Lista de conversas**: busca, + (novo agente, novo canal, agentes prontos), Todas / Não
    lidas, "Precisa de você" no topo e o resto por atividade. Cada item: Broto, nome, função em
    selo, data e a última mensagem (ou o passo que está fazendo). Recolhida, só os Brotos.
  - **Conversa**: suas mensagens à direita, em destaque, as dos outros à esquerda em superfície neutra; no canal,
    o Broto e o nome na cor dele. Passos num cartão que abre, arquivos com baixar e abrir.
    Embaixo, empilhados: "fulano precisa de você" (permitir, recusar, sempre permitir),
    "Trabalhando" e o campo em pílula (+, enviar ou parar).
  - **Painel do agente** (direita): Broto com lápis, nome, função e como trabalha (salvam ao sair
    do campo); Cérebro; Aparência; Regras (permissões, memória, rotinas, computador), cada uma
    numa subpágina do próprio painel.
- **Páginas com navegação própria** (Loja, Biblioteca, Trabalho, Configurações): menu à esquerda
  e uma coluna central.
- **Celular** (abaixo de 64rem): uma coluna; o trilho vira a barra de baixo e a lista abre pelo
  menu. É um layout de celular, não o desktop espremido.
- **Regras visuais**: tabelas nas mensagens rolam de lado em vez de alargar a conversa; estado
  nunca só pela cor (a barra de uso diz também em texto); o que aparece ao passar o mouse aparece
  também ao focar pelo teclado; um controle sem permissão mostra o valor sem convidar ao clique.

## Medidas e contraste da web

Valem para `apps/web/src/molde.css`:

- **Alvo de toque**: no celular, Aprovar e Recusar do pedido aberto ocupam a largura toda,
  empilhados, com altura mínima de 44px.
- **Borda dos campos**: input e textarea usam `--linha-campo`, com contraste de 3:1 no fundo (WCAG
  1.4.11); hover e foco escurecem a partir dela. Desabilitado volta para `--linha`, porque o 3:1 não
  vale para o que não se pode mexer. Os controles (campo, escolha, calendário, relógio, número,
  dica, aviso de campo errado) são nossos, nada do desenho do navegador nem do autopreencher.
- **Resumo de volta nunca esconde a conversa**: no máximo 45% da altura da janela, rolando por
  dentro, com sombra no fim só enquanto há mais para rolar. Com pedido pendente, o resumo cai para
  25%: o "Precisa de você" vem primeiro.
- **Linha de baixo do campo** (rascunho, falha): 12px, alinhada com o começo do texto, logo depois
  do botão +. O recuo de 53px é a borda (1) + o respiro (8) + o botão + (34) + o vão (8) + o
  respiro do texto (2).
- **Rola de lado à vista**: no celular, abas e subnavegação deixam a última meio cortada, e a faixa
  do time some na borda direita, para mostrar que tem mais.
- **Quebrar em vez de cortar**: na linha do teto do mês, o texto tem base de 180px; abaixo disso a
  linha quebra, em vez de o texto encolher e cortar.
- **App de Mac**: a barra de cima arrasta a janela e deixa 84px à esquerda para os botões do
  sistema; botões, links e campos dentro dela não arrastam.
- **Caixa e rádio desabilitados** (`equipe.css`) mantêm a borda de campo, porque são pequenos
  demais para a linha leve; a opacidade de 0,55 vale para o controle e o rótulo juntos, como nos
  campos.
- **Equipe no celular**: abaixo de 64rem as tabelas da equipe viram cartões e as colunas rolam.
- **Alto contraste do Windows** (`forced-colors`): o navegador zera as sombras e troca fundos e
  bordas pelas cores do sistema. Superfícies que se destacam só pela sombra ganham contorno, e
  seleções e focos marcados só por sombra ou fundo usam `Highlight`; nos campos em pílula o anel
  fica na pílula, não no campo de dentro. Contorno não mexe no layout e os temas claro e escuro não
  mudam.

## Telas

| Tela | O que tem |
|---|---|
| Agentes | galeria com o Broto grande de cada agente, estado, cérebro e reserva, filtros, principal marcado |
| Caixa de entrada | pede você (aprovar ali mesmo, revisar), @menções, entregas, notas do cérebro que agentes mexeram e falhas; novos marcados, arquivar |
| Biblioteca | arquivos entregues (busca, filtro por agente, fixados no topo), habilidades (criar, editar, usar) e o cérebro do time (notas com tipo, resumo e seções, [[ligações]], sugestões dos agentes para revisar, saúde, regras e modelos Geral e Desenvolvimento, exportar para Obsidian) |
| Loja | agentes, habilidades e apps prontos para adicionar |
| Início | pedido rápido (vai para o principal), atalhos de habilidades, o time numa faixa, precisa de você, trabalhando agora, entregas, rotinas de hoje |
| Conversa | mensagens com cartões de aprovação (com o motivo do pedido), entrega, erro e pedido entre agentes ao vivo; threads; @menção chama agente no canal |
| Agente | visão, instruções, memória, acesso por grupo de ferramenta e por app, autonomia (modo próprio ou herdado, liberar por um tempo, regras e o efeito), cérebro (provedor, modelo, reserva, principal), computador (máquina, tela ao vivo com assumir e ampliar, arquivos), rotinas |
| Novo agente | página própria: Broto grande, cor, personalidade, nome, função, com o que ajuda, modelo e sugestões prontas embaixo |
| Trabalho | tarefas em quadro, rotinas e operação (o time inteiro de uma vez: capacidade em uso, quem faz o quê e a fila) |
| Equipe | lista, organograma, mapa, pedidos entre agentes (andamento, taxa de resposta, tempo médio, falhas), setores (com autonomia), governança e uso |
| Configurações | geral (tema, "Como fiz"), autonomia (pontos de partida, modo, regras por categoria, teto, validade do pedido de ok, como fica cada agente), provedores, apps (loja com mais de 40 apps e qualquer servidor MCP; várias contas do mesmo app, reconectar, renomear, cabeçalhos extras, app OAuth próprio e região; quem usa e o que cada ferramenta pode), máquinas (neste servidor, Docker, conectada, VPS na DigitalOcean ou Hetzner), cofre (logins e chaves), pessoas (o que cada um vê: todo o time, os seus setores ou só os seus agentes), login e SSO (OIDC por domínio, só pelo SSO, entrada automática, grupos viram cargos e setores), uso e custo (gráfico por dia), auditoria, histórico de mudanças (desfazer), workspace (nome, cor e marca), trazer e levar o time; sua conta (parear celular, sessões); no app de computador, este computador (permissões, quem usa, cópias, notch e telas do notch) e servidor (saúde, cópia, HTTPS e disco) |
| Notch | no app de computador: o Broto do braço direito no topo da tela, com o que pede você, os avisos dele e uma conversa rápida (detalhes em [apps/desktop](../apps/desktop/README.md#notch)) |

## O Broto vivo

Cada agente é um Broto, e o Broto mostra o que está acontecendo sem precisar de texto. Quem desenha
e anima é só o motor do broto-chat-mascot (ADR 0052): o app decide quando, nunca como.

- **Aparência:** cada agente tem cor (as 13 do mascote) e chapéu (nenhum, gorro de Natal ou chapéu
  de bruxa), que mudam em Aparência. O rosto de repouso é automático: ao criar, o agente ganha um dos
  menos usados no time, entre os dez que têm temperamento próprio. Ninguém escolhe isso à mão.
- **Agenda própria:** o id do agente é a semente do Broto, então cada um pisca e olha em volta no
  seu ritmo; dois agentes nunca fazem o mesmo gesto juntos.
- **Estado:** pensando, trabalhando, esperando você, respondeu, falhou e dormindo aparecem no
  próprio Broto, em todas as telas.
- **Temperamento:** cada agente se mexe do seu jeito. Sai da expressão e do id, sem nada guardado:
  quanto se mexe, quais gestos prefere, quanto liga para o mouse. Dois agentes "curiosos"
  se parecem, mas não são iguais.
- **Gestos ociosos:** um agendador único sorteia gestos naturais (olhar, balançar, bocejar) no
  ritmo de cada Broto, no máximo 2 ao mesmo tempo. Nada em Broto pequeno (menos de 24 px), parado,
  fora da tela ou com movimento reduzido. De madrugada, mais bocejos.
- **Reações a eventos:** o que acontece com o agente vira gesto do catálogo (mensagem chegando,
  execução começando, ferramenta falhando, pedido de ok, entrega, tarefa feita, erro). Todos os
  Brotos do agente reagem juntos; um evento passa por cima do gesto ocioso, e há intervalo mínimo
  para não virar metralhadora. Em entrega e tarefa feita, um ou dois outros Brotos dão uma espiadinha.
- **Ponteiro:** parar o mouse sobre o card faz só aquele Broto reagir, conforme o temperamento.
  Só com mouse, nunca em tela de toque.
- **Interação:** os Brotos grandes (galeria, perfil, conversa, faixa do time, vazios) ficam
  atentos com o ponteiro em cima, pulam de alegria no clique, ficam mais animados a cada clique
  seguido e gostam de carinho (passar o ponteiro de um lado para o outro).
- **Conversa:** enquanto você escreve, o Broto do agente olha para o campo e presta atenção; ele
  pensa num balão com reticências antes de responder; a conversa vazia começa com um oi.
- **Entrar:** o Broto olha o campo que você preenche, desvia o olhar da senha, fica triste com
  erro e acena quando entra.
- **Trilho:** o Broto do logo resume o time: esperando seu ok, trabalhando, ou dormindo de
  madrugada.
- **Custo:** Brotos pequenos (até 40 px) desenham sem desfoque e a 30 quadros; fora da tela
  param de desenhar. Com movimento reduzido não há pulos.

## O que veio de cada referência

- **Gerenciador Local:** agentes como galeria de mascotes grandes, com personalidade e reações; configurações do agente ao lado da conversa;
  modelos de reserva; uso com custo em destaque e gráfico diário; loja de agentes prontos.
- **Grok Bot:** agente principal que sabe o que os outros fizeram; habilidades chamadas com `/`;
  memória por agente que você revisa; rotinas por horário ou por evento (webhook); nome que já
  sugere o papel ao criar; primeiros pedidos sugeridos; atalhos de teclado (⌘/).
