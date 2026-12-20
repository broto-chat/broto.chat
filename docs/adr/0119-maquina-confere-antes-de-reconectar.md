# 0119. A máquina confere a conexão antes de reconectar

Data: 16/12/2026 · Estado: aceito (ajusta o vigia de sono do #538)

## Contexto

No primeiro uso com 14 agentes trabalhando num Mac, a máquina "Este servidor" caiu e voltou 16 vezes em pouco mais de uma hora, a cada um ou dois minutos, por uns 15 segundos de cada vez. Os comandos que os agentes rodavam nesse intervalo falharam, até um `echo ok`.

O vigia de sono reconecta sempre que o relógio do processo pula mais de 25 segundos. Esse pulo também acontece sem sono nenhum: com o sistema ocupado, ou com o App Nap do Mac segurando os relógios de um processo em segundo plano. Nesses casos a conexão está viva, e derrubá-la mata as ordens que estavam no meio.

## Decisão

- Quando o relógio pula, a máquina manda um `ping` ao servidor e espera o `pong` por 5 segundos.
  - Se o pong chega, a conexão fica e o registro diz que o relógio pulou.
  - Se não chega, ou se a conexão já estava fechada, ela reconecta como antes.
- O servidor responde ao `ping` com o mesmo número. Um servidor antigo não responde, e a máquina reconecta depois dos 5 segundos.

## Consequências

- O sono de verdade continua reconectando: a conexão morta não responde ao ping.
- Um pulo do relógio sem sono deixa de derrubar os comandos dos agentes.

## Notas

- O vigia de sono compara o relógio de parede a cada 5 s; um salto de mais de 20 s além da batida
  conta como sono. O relógio do vigia não segura o processo ligado.
- As ordens em andamento ficam por conexão. Quando ela cai, as dela ficam interrompidas (o servidor
  já falhou o pedido com motivo) e a resposta atrasada não vai pela conexão nova. A chave é conexão
  mais id, porque os ids do servidor (o1, o2...) recomeçam quando ele reinicia: um o1 velho não
  apaga nem engole o o1 da conexão nova.
