# 0094. Explorador de versão: um agente usa o app como uma pessoa e abre o que quebra

- Status: aceito
- Data: 2026-12-15
- Relacionados: 0088 (mapa e provas), 0090 (provas na tarefa), 0092 (níveis de confiança)

## Contexto

Teste automático confere o que alguém lembrou de escrever. O que escapa aparece quando uma pessoa
usa o app: um clique que quebra, uma tela que dá erro no celular, o tema escuro esquecido. Com
muitos agentes entregando todo dia, alguém precisa usar o app a cada versão, e esse alguém pode ser
um agente, desde que o laço de correção já seja confiável.

## Decisão

1. **Um explorador só** (`packages/motor/src/explorador.ts`): abre cada função do mapa num Chrome sem
   tela, tira os quatro prints e, com cliques, aperta o que dá para apertar na tela, uma coisa por
   vez, recarregando entre um e outro. Junta exceções e erros do console de cada clique. Nunca clica
   no que apaga, paga, envia, publica ou sai. Usa só o que o Bun e o Node 22 têm.
2. **O mesmo código serve a todos**: `bun run prova` (com `--cliques N` para explorar) no
   broto.chat, e a ferramenta `explorar_app` nos projetos dos clientes. O servidor monta o explorador
   num arquivo JavaScript e leva para a pasta do agente, onde roda com `bun` ou `node`.
3. **`explorar_app`** lê do `broto.json` o mapa e as provas: endereço, como montar e como subir o
   app. Roda tudo, devolve as funções com erro por tela e, numa tarefa, anexa os prints com erro como
   provas. A descrição manda apontar só para teste ou demonstração e, a cada problema: tarefa,
   `preparar_copia`, corrigir a causa, `verificar_projeto` e `anexar_prova`.
4. **Os modelos de agente trazem a estrutura**:
   - o Dev trabalha em cópia própria, testa antes, verifica antes do PR, anexa prova e transforma
     correção em regra;
   - a QA explora cada versão e devolve tarefa sem prova.

   Uma rotina com gatilho de versão nova (webhook do deploy ou do release) chamando a QA fecha o laço.

## Consequências

- Explorar clica em coisas de verdade: em produção, mesmo sem os verbos perigosos, pode mudar dados.
  Por isso o endereço vem do contrato, que aponta para teste ou demonstração.
- No broto.chat, o explorador da noite passa a clicar em até 3 coisas por tela
  (`bun run prova --todas --cliques 3`).

## Nota: como o explorador roda

Os cliques acontecem uma vez por função, no computador e no tema claro; os outros prints não clicam. No CI do GitHub e como root o Chrome não abre com o sandbox do sistema, por isso existe a opção de abrir sem ele (e como root ela vale sozinha).
