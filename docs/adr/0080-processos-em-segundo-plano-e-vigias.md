# 0080. Processos em segundo plano e vigias

- Status: aceito
- Data: 2026-12-15

## Contexto

`rodar_comando` espera o comando terminar, com limite de 10 minutos. Um servidor de
desenvolvimento (`npm run dev`) nunca termina, e um build ou uma bateria de testes longa prende a
execução inteira do agente. Sem jeito de deixar algo rodando, o agente não sobe o projeto que
acabou de instalar, e não tem como dizer "me avise quando o build acabar" sem ficar conferindo em
loop.

## Decisão

1. **Três ferramentas no grupo `comandos`:**
   - `processo_iniciar` (escrever, risco alto): roda o comando num grupo de processos próprio e
     volta na hora com o id. Recebe as mesmas chaves do cofre que `rodar_comando`; a saída lida
     depois sai com os valores escondidos.
   - `processo_ver` (ler): sem id, lista os processos; com id, mostra estado, código, portas
     anunciadas na saída (`localhost:5173`, `port 3000`) e as últimas linhas.
   - `processo_parar` (escrever, risco baixo): TERM no grupo, KILL depois de 5 s.
2. **Um gerente só, nos dois lugares** (`@broto/tipos/processos`, `GerenteDeProcessos`): na
   máquina do agente, pela ordem `processo` do protocolo; sem máquina, na pasta do agente no
   servidor. Saída em `.broto/processos/<id>.log` (até 20 MB), estado em `estado.json`.
   Até 6 processos rodando por agente. Processo de antes de um reinício vira `perdido`.
3. **Vigias** (tabela `vigias`): um pedido de "me acorde quando…", com conversa, thread, pessoa,
   alvo, próxima conferência e prazo. O relógio do motor confere as vencidas; quando a condição
   acontece, o motor acorda o agente na conversa de origem uma vez só (`recebe` com a chave
   `vigia:<id>`) e a vigia fica `disparou`. Depois do prazo, `vencida`, sem acordar ninguém.
4. **A primeira vigia é o fim de processo.** `processo_iniciar` cria uma por padrão
   (`avisar_ao_terminar`), conferida a cada 15 s, com prazo de 7 dias. O aviso traz o código de
   saída, a duração e as últimas 30 linhas. Parar de propósito cancela a vigia. Máquina desligada
   adia a conferência; processo sumido avisa que a máquina pode ter reiniciado.
5. O servidor, ao sair, termina os grupos que abriu.

## Consequências

- O agente sobe um projeto e segue conversando; o fim de um build vira uma mensagem que retoma o
  trabalho, sem rotina nem loop.
- A tabela de vigias é a base dos próximos "voltar quando": link de webhook e página observada.
- Processos sobrevivem ao fim da execução, então ocupam a máquina até alguém parar; o limite de 6
  e o rastro `comando.processo` deixam isso visível.
- Ainda não há tela de processos na web; eles aparecem no rastro e pela ferramenta.

## Adendo (2026-12-15): a saída com chaves do cofre

Um processo iniciado com chaves do cofre podia imprimir uma delas, e o aviso da vigia levaria a
última parte da saída sem máscara para a conversa. Agora o processo guarda os nomes das chaves
que recebeu (e se levou o GitHub do time), a vigia também, e toda leitura da saída (o aviso e
`processo_ver`) passa pela máscara. Depois de um reinício, os valores são buscados de novo pelo
nome; sem conseguir, a saída fica retida e o aviso diz isso, em vez de mostrar uma chave.

## Adendo (2026-12-19): detalhes do gerente

- A saída junta stdout e stderr no mesmo log. Passou de 20 MB, o log para de crescer com um aviso
  no fim e o processo continua rodando: o disco não enche com um log infinito.
- O grupo próprio é para parar derrubar o comando e tudo o que ele abriu (npm, node, esbuild).
- O `estado.json` guarda os 40 processos mais novos; os logs dos mais antigos continuam na pasta.
- As portas vêm da saída (`localhost:3000`, `0.0.0.0:8080`, `port 5173`, `porta 4000`), só entre
  80 e 65535, e ficam gravadas no estado quando mudam.
