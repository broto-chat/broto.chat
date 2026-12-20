# 0099. Trazer e levar o time

- Status: aceito
- Data: 2026-12-15
- Relacionados: 0031 (habilidades), 0048 (preferências do Broto), 0084 (segundo plano)

## Contexto

Quem já tem um time de agentes em outro app não começa do zero: tem instruções escritas ao longo
de semanas, habilidades, canais com quem responde o quê, dezenas de rotinas e algumas memórias.
Recriar isso à mão é o que impede de testar o broto.chat. O caminho inverso também importa: quem
monta o time aqui quer poder levá-lo para outro workspace, ou para outro app, sem ficar preso.

Outros gerenciadores de agentes exportam o workspace inteiro num pacote JSON (`*.bundle`, versão
1): agentes com instruções e aparência, habilidades como SKILL.md, canais com seus agentes e quem
responde sozinho, rotinas com cron ou regra de agenda, notas de memória, e o que ficou de fora.

## Decisão

1. **Um formato aberto daqui, `broto.time` versão 1** (`packages/tipos/src/time.ts`, descrito em
   `docs/formato-do-time.md`): agentes, habilidades, canais, rotinas e memórias, cada item com a
   `chave` da origem. É o que exportamos e o que a importação aplica.
2. **Ler o pacote de outro gerenciador** é traduzir para esse formato, numa função pura que roda no
   navegador (prévia) e no servidor (que lê o arquivo de novo e é quem decide):
   - `@apelido` de lá vira `@Nome` daqui nas instruções, rotinas, canais e memórias, para as
     menções seguirem chamando o colega certo;
   - regra de agenda vira cron de 5 campos quando cron a escreve (diária, semanal, por hora, mensal,
     anual); a que não cabe (a cada 2 semanas, horários com minutos diferentes, por evento) fica
     listada em "Fica para você configurar aqui", com o motivo;
   - cores e olhos viram a cor e o rosto do Broto; o modelo de lá não vem;
   - o canal de todos (`general`) é o `#geral` daqui.
3. **Prévia, depois aplicar** (`POST /api/w/:ws/time/previa` e `/time/importar`, com
   `agentes.criar`). Cada item vira `criar`, `atualizar`, `igual` ou `pular` com o motivo. A pessoa
   desmarca o que não quer; o que depende de algo desmarcado (a rotina de um agente que não vem) sai
   junto. Aplica na ordem habilidades, agentes, canais, rotinas, memórias, um item por vez: um erro
   não para os outros.
4. **Origem guardada** (tabela `importados`, por workspace e por quem importou): importar o mesmo
   pacote de novo deixa igual o que não mudou e atualiza o que mudou na origem. Nada que a
   importação não criou é mudado: um agente com o mesmo nome aqui faz o importado chegar como
   "Lia 2"; um canal com o mesmo nome é adotado (os agentes só entram nele, sem mexer no modo de
   quem já estava lá); uma habilidade com o mesmo nome fica de fora.
5. **Regras de segurança**: o texto que parece senha ou chave chega como `[oculto]` (o mesmo filtro
   dos logs), e a prévia avisa. Rotinas chegam sempre desligadas; numa nova importação, a rotina
   fica ligada ou desligada como a pessoa deixou. O modelo de lá nunca é usado: os agentes novos
   pegam o cérebro escolhido na prévia (padrão do time, senão o do agente principal). Memória de um
   agente vai para a memória dele; do time todo, vira página do cérebro.
6. **Levar o time** (`GET /api/w/:ws/time/exportar`, com `workspace.ajustes`): agentes, habilidades,
   canais não arquivados com seus agentes, rotinas e memórias ativas. Nunca vão: cofre, chaves,
   contas de IA, conexões, máquinas, mensagens, execuções, uso e auditoria. Importado noutro
   workspace, volta igual (o teste faz a ida e a volta).
7. **A tela**: Configurações › Trazer e levar o time. Só esta tela diz o nome do app de onde o
   arquivo veio, para a pessoa reconhecer; o resto do produto, a documentação e o código não citam
   outros produtos. Novo agente ganha o atalho "Trazer um time de outro app".

## Consequências

- Um time inteiro (no teste real, 14 agentes, 5 canais, 39 rotinas, 2 habilidades e 2 memórias)
  chega em um passo, com as menções e as agendas funcionando aqui.
- Importar de novo é seguro e serve para sincronizar enquanto as duas ferramentas convivem.
- Um novo app de origem é só uma função que traduz o pacote dele para `broto.time`.
- Fica para depois: histórico de conversas, pastas de agentes em arquivo (SOUL.md, AGENTS.md,
  skills/) e desfazer uma importação inteira (a tabela já diz o que ela criou).

## Nota: detalhes da aplicação

- A escolha da prévia é uma lista de `tipo:chave`; sem lista, vem tudo.
- Um canal arquivado com o mesmo nome fica de fora (`existe`): não se cria outro igual nem se mexe
  no arquivado.
- Rotina sem canal vai para a conversa direta de quem importou com o agente. Na exportação, a
  rotina que posta numa conversa direta sai sem canal.
- O que veio numa importação anterior também liga os itens novos (um canal novo recebe o agente
  que já tinha vindo).
- Habilidade usada por um agente só fica presa a ele; usada por vários, ou por nenhum, vale para o
  time.
- Sem cérebro escolhido, padrão do time nem agente principal, os agentes chegam no modelo demo.
