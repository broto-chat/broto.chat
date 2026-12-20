# 0145. Time que se entende: quadro legível, status só quando muda, regras do PR no CI e navegador sem tela

Data: 17/12/2026 · Estado: aceito

## Contexto

O mesmo dia de trabalho do ADR 0136 (16/12/2026, o time que cuida do próprio broto.chat no broto.chat local) deixou quatro problemas de comunicação e de controle, além dos de carga:

- A PM não tinha como ler o quadro de Tarefas. As ferramentas só criavam tarefa e comentavam. Ela fez a triagem sem conferir, escreveu "cada issue tem dono" e voltou atrás 4 minutos depois. Dois agentes trabalharam na mesma tarefa, e outra passou por três donos em mensagens diferentes.
- Os retornos repetiam o mesmo status a cada 10 ou 20 minutos ("continua parado", "sigo esperando"), cada vez com outras palavras. Um agente mandou seis desses, outro sete. A trava de repetição só pegava o texto quase igual à última mensagem.
- Coautor e formato dos PRs eram conferidos à mão por dois agentes, com falhas.
- A Seiva disse que a máquina "não tem tela". "Este servidor" no Mac não tem área de trabalho virtual (Xtigervnc é do Linux) e não achava o Chrome, que no Mac fica fora do PATH. O prompt, por ser macOS, ainda descrevia "um computador de verdade" com tela, mouse e teclado.

## Decisão

- **Quadro legível.** `ver_quadro` lista as tarefas com número, estado, título, dono, prioridade, prazo e plano, com filtro por estado, dono e palavras. `ler_tarefa` traz uma tarefa inteira pelo número: descrição, quem criou, plano, diário, provas e os últimos comentários. As duas são de leitura e valem com tarefas em `ler`.
- **Quem vê o quê no quadro** é a regra das notas: o agente vê as tarefas sem dono, as dele e as de colegas sem setor ou do mesmo setor. O principal vê o quadro todo. `comentar_tarefa` segue a mesma regra. O prompt manda conferir o quadro antes de afirmar quem cuida de quê.
- **Falar só quando muda.** Num retorno, ou quando nenhuma pessoa acordou o agente, um status sem novidade (`ehStatusSemNovidade`: "continua", "segue", "ainda" com "parado", "esperando", "fora do ar", ou "nada mudou") fica calado se a última mensagem do agente na conversa, nas últimas 3 horas, já era um. Texto com sinal de que algo andou (pronto, voltou, abri, PR #N) nunca conta como status. Quem foi chamado por uma pessoa sempre responde. O retorno marcado pelo broto pede a marca de silêncio quando nada mudou, em vez de "diga de quem depende, uma vez só".
- **Regras do PR no CI.** O passo "regras do PR" (`scripts/regras-do-pr.ts`) quebra o PR quando o título ou um commit sai do formato `tipo(escopo): o que mudou`, quando falta `Co-Authored-By: Claude` ou aparece outro coautor, e quando o título tem travessão. Merge e robôs ficam de fora. PR sem issue citada só ganha um aviso, porque o time ainda não liga toda mudança a uma issue. A conferência foi para o CI porque, no primeiro uso real, dois agentes conferiam coautor e formato de cada PR à mão e deixavam passar. O script lê o evento do PR em `GITHUB_EVENT_PATH` e só roda no CI de um `pull_request`.
- **Navegador sem tela.** Quando a máquina não tem área de trabalho, o navegador do agente roda sem janela, com o perfil dele (`argsSemTela`). A foto é a da página, e o mouse e o teclado viram eventos dentro dela (`eventosDoMouse`, `eventosDoTeclado`), sem tocar na tela de quem está no computador. O Chrome é procurado onde cada sistema o instala. O prompt descreve esse caso como ele é e manda tentar `navegador_abrir` antes de dizer que não há tela.

## Consequências

- A PM e o PM-agente leem o quadro sem pedir a uma pessoa. Um agente de setor não vê as tarefas de outro setor, nem os comentários delas.
- O status calado não marca outro retorno pela promessa ("volto a olhar em 1 hora"). O agente volta quando alguém responde, quando ele mesmo marcou com `agendar_retorno` ou quando a máquina volta.
- Um status repetido com outras palavras, mas sem as palavras da lista, ainda passa. A lista cresce quando aparecer um caso novo.
- PR com commit fora do formato precisa reescrever o ramo antes de entrar. O passo ainda não é obrigatório na proteção da `main`: entra nela depois de rodar verde no primeiro PR.
- No navegador sem tela, `pedir_ajuda_na_tela` não serve: não há tela para a pessoa assumir, e o login que só ela pode fazer vira pedido na conversa. Programa com janela continua sem abrir nessa máquina.
