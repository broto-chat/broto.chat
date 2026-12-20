# 0131. Ícones lisos para a pessoa e símbolo para o workspace

- Status: aceito
- Data: 2026-12-16

## Contexto

O botão da conta, no pé do trilho, mostrava o Broto animado do time, igual para todo mundo. O
quadradinho do workspace mostrava as iniciais do nome sobre uma cor apagada: dois times com a mesma
inicial ficavam iguais no seletor, e não havia como pôr a logo do time.

## Decisão

1. **Um conjunto só de ícones lisos,** em `@broto/tipos` (`icone.ts`): 15 formas (a primeira é o
   Broto parado, desenhado com a mesma fórmula do mascote) e 12 cores do agente (o creme fica de
   fora, some no tema claro). Um ícone é guardado como `icone:<forma>:<cor>`.
2. **A pessoa** guarda o ícone em `foto`, no lugar da imagem. Quem não escolheu vê o Broto dourado.
   Esse avatar ocupa o botão da conta no trilho; o ponto azul avisa quando algo espera a pessoa,
   o que antes o Broto animado mostrava.
3. **O workspace** ganha `ajustes.simbolo` e `ajustes.logo`. A logo, quando há, vale; senão, o
   símbolo. Um workspace novo nasce com forma e cor sorteadas; um antigo, sem símbolo, usa um tirado
   do id, sempre o mesmo.
4. **O Broto é só da pessoa.** O sorteio, o símbolo tirado do id e a escolha nos ajustes nunca dão
   o Broto, e a API recusa. Vários times com o mascote na tela não se distinguem, e o avatar padrão
   da pessoa já é ele.
5. **Pedir a logo:** sem logo, quem tem `workspace.ajustes` vê um "+" no quadradinho e "Adicionar
   logo" no menu do seletor, que leva a Configurações › Geral. A imagem é reduzida a 128×128 em PNG
   no navegador, para manter a transparência e caber nos ajustes.

## Consequências

- `ajustes.logo` vai junto com os ajustes em toda resposta do workspace. A redução no navegador e o
  limite de 150 KB na API mantêm isso pequeno.
- A marca do workspace não usa mais a cor de acento (ADR 0066) nem as iniciais.
- O app de celular ainda não mostra o ícone da pessoa nem o símbolo do workspace.
- O símbolo tirado do id usa o hash FNV-1a: ids gerados em sequência, com o mesmo começo, ainda
  caem em símbolos diferentes.
