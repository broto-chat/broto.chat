# 0066. A cor do workspace vira o acento da interface

- Status: aceito
- Data: 2026-12-14

## Contexto

Todo workspace tinha o mesmo azul. Quem está em mais de um time não sabe, de relance, em qual está.
Um time também quer o app na cor dele.

## Decisão

1. **A cor troca só o acento** (`--acento` e `--sobre-acento`): links, seleção, contadores, foco e
   botões de acento. O resto continua igual em todo workspace, porque cada cor tem um significado:
   - o grafite da interface;
   - o ouro do Broto e do "pede você";
   - erro, risco e pronto;
   - a cor de cada agente.
2. **Guardada uma vez,** em `ajustes.cor` (`#rrggbb` em minúsculas; `null` volta ao azul). Quem pode
   mudar é quem tem `workspace.ajustes`, pela mesma rota dos outros ajustes. A mudança entra no
   histórico e avisa o workspace (`workspace`), e todo app aberto repinta sem recarregar.
3. **Derivada por tema, numa função pura** (`acentoDoTema` em `@broto/tokens`):
   - a cor só muda de luminosidade, o mínimo necessário, em passos de 1%: escurece no claro e
     clareia no escuro; a cor rara que não chega lá nesse sentido tenta o outro, e se nenhum passa
     fica o acento do tema;
   - o resultado passa 4,5:1 no fundo e na superfície do tema;
   - o texto por cima é branco ou grafite, o que passar 4,5:1;
   - a cor padrão devolve o acento do tema exatamente como era.
   Os testes conferem o contraste das cores sugeridas e de cores ruins de propósito (amarelo puro,
   branco, preto, vermelho puro).
4. **Na tela:** enquanto o workspace está aberto, uma folha de estilo troca as duas variáveis nos
   mesmos seletores dos tokens (escuro, claro e "sistema"). Fora do workspace (login, entrada) fica
   o azul.
5. **Escolha:** em Configurações › Geral, oito cores sugeridas em bolinhas, cada uma já como fica no
   tema da tela. A primeira é o azul de sempre. A API aceita qualquer `#rrggbb`.

## Consequências

- Uma cor muito clara ou muito escura aparece mais escura no claro e mais clara no escuro. Não
  aparece como foi escolhida, mas continua legível.
- A marca do workspace no seletor (#521) ainda usa a cor sorteada pelo id. Usar esta cor ali fica
  para depois que os dois PRs entrarem.
