# 0191. O `Motor` em partes: uma cadeia de classes em `packages/motor/src/motor/`

Data: 18/12/2026 · Estado: aceito (segue as ADRs 0087, 0159, 0189 e 0190)

## Contexto

`packages/motor/src/motor.ts` tinha cerca de 3.600 linhas: a classe `Motor` inteira (fila, decisões,
contexto do agente, a rodada, o desfecho, rotinas, vigias, delegações) e os ajudantes dela. Como o
`Banco` (ADR 0189), os chamadores usam `motor.metodo(...)` e `new Motor(...)`, e isso não muda. A
diferença para o `Banco` é que o `Motor` tem estado (campos) e muitos métodos privados que se chamam
entre as partes.

## Decisão

- **Uma cadeia de classes abstratas**, uma parte por arquivo em `packages/motor/src/motor/`, cada
  uma estendendo a anterior: `base.ts` (campos, construtor, fila e caixa de entrada, trava de disco,
  `depois`), `contexto.ts` (provedor, uso e tetos, o sistema do agente), `memoria.ts` (curadoria),
  `controle.ts` (parar, decidir pedidos de ok, delegações), `desfecho.ts` (verificador, postar,
  tarefa longa), `preparo.ts` (anexos, primeiro turno, espera antes de começar), `vigias.ts`,
  `rotinas.ts`, `roda.ts` (a rodada de uma execução) e `fila.ts` (consumir eventos e processar). O
  `Motor` em `motor.ts` estende a última e só acrescenta `encerra`.
- **Quem chama está depois de quem é chamado.** A ordem da cadeia segue o grafo de chamadas; o único
  caminho de volta (`enfileira`, na base, chama `processa`, que está em `fila.ts`) é um método
  abstrato na base.
  Assim os membros seguem `protected` (eram `private`), sem `this:` nem métodos públicos a mais.
- **Os ajudantes de fora da classe** vão para o arquivo da parte que os usa; os de mais de uma parte,
  para `motor/comum.ts`. Os chamadores importam do arquivo novo.
- `roda` é um método só de cerca de 730 linhas e ficou inteiro em `roda.ts`: quebrá-lo seria
  mudar o código, não mudá-lo de lugar.

## O porquê que estava nos comentários do código

- **Fila e caixa de entrada.** Evento com chave não entra duas vezes (webhook repetido, rotina vista
  por dois servidores); mensagens esperam um pouco (padrão 800 ms) para as seguidas virarem uma
  execução. Os eventos prontos viram um lote por agente e lugar, numa transação, para dois
  servidores não pegarem o mesmo lote; agente com trabalho rodando espera. Alerta repetido da mesma
  origem vira resumo, e há teto de trabalhos por agente na janela (#534); o que a pessoa pediu fica
  na caixa e ela é avisada uma vez. Modelo local roda poucas execuções juntas (ADR 0005), e sair por
  aborto não consome a vez de outro. O lease identifica o processo (máquina, pid e sorteio) e vence
  em 60 s sem renovar.
- **Trava de disco.** Trava antes que uma gravação falhe pela metade: para o que roda, devolve à fila
  (a volta retoma do histórico) e não começa nada; travado, nem os eventos viram execução, e rotina,
  prazo, vigia e curadoria esperam. Chamar de novo não faz nada. `depois` não segura o processo, não
  roda depois de `encerra()`, e um erro fica registrado em vez de derrubar o processo.
- **Decisões.** A decisão fica presa ao pedido e à versão que a pessoa viu (#533); pedido resolvido,
  inexistente ou versão velha não muda nada e fica no rastro como `aprovacao.ignorada`. Duas decisões
  ao mesmo tempo dão uma só. Ação que não volta só se aprova segurando. Decisão que chega depois de o
  agente desistir de esperar acorda o agente na mesma conversa. Parar tudo sem confirmar só diz o que
  pararia; parar de novo não muda nada. Pedido de ok que ninguém decide a tempo expira e a execução
  segue como recusada; "assuma a minha tela" espera a pessoa.
- **Contexto do agente.** A língua é a de quem cuida do agente. O gasto do mês conta modelo sem preço
  como zero para o workspace e pelo mais caro da tabela para a pessoa, para o limite não valer zero;
  o aviso dos 80% e do limite sai uma vez por mês e por pessoa. Endereço de conta compatível com
  OpenAI vindo do cofre passa pela busca segura (#1018); só o do ambiente do servidor ou
  `CONTAS_IA_REDE_PRIVADA` liberam rede interna. Com o GitHub do time ligado, todo agente sabe que ele
  serve ao git e ao gh (ADR 0062). Sem acesso a comandos, o agente diz isso e quem libera. Quando
  máquina, GitHub ou conta de IA param para todos, é um incidente só, não sete agentes pedindo a
  mesma coisa. Memória pequena vai inteira; grande, as mais recentes, e o resto pela busca. Sem
  área de trabalho, o navegador roda sem janela e o agente não ouve "computador com tela". O que o
  servidor tem é conferido de novo a cada 10 minutos; sem máquina, o agente instala na própria pasta
  sem pedir licença. A pasta compartilhada (ADR 0083) aparece como `compartilhada/`.
- **Primeiro turno e anexos.** O primeiro turno leva o que muda a cada execução, e o sistema fica
  estável para o cache do provedor. Numa tarefa, a sessão começa pelo plano e pelo diário. Anexos e
  entregas de colegas (até 100 MB, só da pasta do autor) vão para `recebidos/`; arquivo sumido deixa a
  linha e o agente vê que não chegou; máquina desligada ou arquivo grande deixa o anexo no servidor.
  O resumo de conversa longa roda fora do caminho da resposta.
- **Antes de começar.** Conta de IA no limite com hora de volta: a execução espera na fila e quem
  pediu lê um aviso só; trabalho automático com a máquina fora espera calado; segundo plano demais
  entra aos poucos. Agente pausado ou sem verba não começa, mas uma aprovação já dada continua.
- **A rodada.** As reduções da conversa valem (#561), e sem conseguir lê-las nada passa. A tela da
  conversa usa o mesmo cálculo de acesso da execução (`escopoDoMotor`), então nunca mostra um acesso
  que a rodada não terá. Com
  ferramentas demais, as dos conectores ficam adiadas e o modelo as acha pela busca (ADR 0041), que
  só olha o kit já filtrado; nome e descrição de app entram como dado (#526). O que escreve é anotado
  antes de rodar e não se repete numa retomada; o que vem de fora vai limpo e embrulhado como dado.
  Quem roda no local nunca cai para a nuvem (ADR 0028), e o Claude Code conta como nuvem; a conta da
  reserva vem só do item da reserva, validado pelo servidor. O Anthropic recebe todas as ferramentas
  com as adiadas marcadas, para o cache valer. Provedores com programa próprio usam as ferramentas do
  broto pela ponte MCP, e comandos sempre vão pelo broto (ADR 0085). Erro transitório repete no mesmo
  provedor; estouro do limite de tempo não repete ali e segue para a reserva ou a fila; limite com
  hora de volta espera na fila; conta desconectada confere de novo a cada 2
  minutos por até meia hora. A saída do programa nunca vai à conversa, mas o dono acha o motivo no
  relatório de erros. Uma execução pode levar até 3 h em segundo plano; na conversa, o limite de
  sempre.
- **Desfecho.** O verificador vê o pedido e a ação, nunca o que as ferramentas devolveram. Pedidos de
  ok seguidos da ponte entram na mesma mensagem. Agente acordado por colega, retorno ou vigia pode
  ficar quieto quando nada mudou, e "continua parado" sai uma vez em 3 horas; pedido de colega que
  espera resposta sempre responde. A cadeia de agentes tem limite sem uma pessoa, e dois agentes não
  trocam mais de 8 chamadas em 30 minutos. Agente que promete voltar e não marca nada ganha o retorno
  marcado. Resposta vazia não vira bolha em branco. Numa tarefa, item aberto faz o agente voltar
  sozinho até o limite; plano feito passa por um avaliador separado; tarefa esperando alguém ou um
  trabalho em segundo plano fica em andamento, em vez de cair em revisão sem nada feito.
- **Memória.** A curadoria junta repetidas e tira o que foi substituído, só no que o agente aprendeu;
  uma lembrança de pessoa nunca sai por uma do agente. Um agente por vez.
- **Rotinas e vigias.** O disparo tem chave e não roda duas vezes; o avanço da próxima vez é troca
  condicional entre servidores. O corpo do webhook é dado, nunca instrução. Queda de processo fica no
  rastro e só aparece na conversa quando uma pessoa espera, uma vez. A vigia acorda uma vez só;
  máquina desligada confere depois; a saída de processo vai mascarada ou não vai.
- **Delegações.** Travas contra ciclo, repetição e cadeia longa; trabalho combinado para um canal
  acontece lá.

## Consequências

- `motor.ts` tem 13 linhas; o maior arquivo é `roda.ts` (cerca de 760), seguido de `contexto.ts`
  (cerca de 520).
- Método novo vai na parte que o usa; se ele chama uma parte que vem depois na cadeia, a parte dele
  muda de lugar ou ganha um método abstrato na base.

## A gestão do time em `gestao/` (#744)

`packages/motor/src/gestao.ts` (cerca de 970 linhas) foi para `packages/motor/src/gestao/`:
`confere.ts` (os ganchos, quem responde e se dá para aplicar), `aplica.ts` (aplicar um item no
banco) e `desfaz.ts`. O porquê dos comentários que saíram:

- É o mesmo caminho para o agente principal, para uma proposta aprovada e para desfazer pela tela:
  confere a permissão de quem responde pela mudança, aplica, grava antes e depois no histórico e
  registra na auditoria. Segredo nunca passa por aqui: valor do cofre, token de app e endereço de
  servidor só mudam pela tela, por uma pessoa; apagar uma máquina na nuvem também.
- Ninguém dá o que não tem, e o papel de dono não passa pela gestão. Dar a gestão do time a outro
  agente pede o mesmo que mudar os ajustes. Quem cuida de um agente mexe nele sem "editar agentes";
  quem lidera um setor (ou cobre quem lidera) mexe nele sem "organizar o time"; num canal, as
  exceções dele valem acima do padrão.
- Agente novo nasce com o seu Broto (cor menos usada, chapéu e rosto sorteados, como na tela), e
  quem programa ou testa já nasce com o terminal. Agente somente local só uma pessoa muda (ADR
  0028). Acessos e autonomia juntam com o que já existe.
- Desfazer pede a mesma permissão de fazer e também não dá o que quem desfaz não tem. Agente criado
  vai para o arquivo; rotina, cargo ou setor criados são apagados; convite não aceito é cancelado;
  quem saiu volta com os mesmos cargos e setores; cofre, app e máquina apagados não voltam. Se o
  mesmo campo mudou de novo depois, pede para desfazer a mais nova primeiro.
