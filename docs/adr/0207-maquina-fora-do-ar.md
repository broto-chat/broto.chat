# 0207. Máquina fora do ar: ligada, dormindo ou fora, e a espera do trabalho

Data: 21/12/2026 · Estado: aceito

## Contexto

A máquina já reconecta ao acordar e retoma ou marca como interrompido o que fazia. O servidor, porém, só sabia se havia uma conexão aberta. Não guardava quando a máquina deu sinal de vida pela última vez, e um notebook que dormiu deixava a conexão pendurada até ela cair sozinha.

Quando a máquina estava fora, as ferramentas do agente falhavam na hora com "a sua máquina está desligada agora", mesmo que ela voltasse segundos depois, e a mensagem não dizia desde quando.

## Decisão

- A situação da máquina é uma regra pura em `packages/tipos` (`situacaoDaMaquina`), a partir de três sinais:
  1. há uma conexão aberta;
  2. a última vez vista (qualquer mensagem da máquina ou resposta ao ping do servidor);
  3. se a última conexão caiu sem fechar (código 1006 ou 1011).
- Ligada: conectada e com sinal há no máximo 90 segundos. Dormindo: conectada e calada por mais tempo, ou caiu sem fechar há no máximo 30 minutos. Fora: o resto, inclusive quem desligou de propósito.
- O servidor cutuca as máquinas ligadas com um ping a cada 30 segundos. A última vez vista fica em memória e vai ao banco (`last_signal`) no máximo uma vez por minuto, e sempre ao cair. A queda sem aviso vai numa coluna nova, `left_without_notice`.
- O trabalho que precisa da máquina pergunta à central antes de mandar a ordem. Ligada, segue na hora. Calada, recebe um ping e segue quando ela responder. Fora ou dormindo, espera ela dar olá de novo, até `MAQUINA_ESPERA_S` (padrão 120 segundos). Passou do tempo, a ferramenta falha com o motivo no fuso do workspace, como "The agent's computer has been offline since 09:12. I tried for 2 minutes." (em inglês, como as outras mensagens das ferramentas). O agente recebe esse texto e conta na conversa.

## Consequências

- Uma máquina que pisca (sono curto, troca de rede) não derruba mais o trabalho: ele espera e segue.
- Um trabalho com a máquina fora segura a execução por até 2 minutos antes de falhar. Quem quer falha rápida baixa `MAQUINA_ESPERA_S`; 0 falha na hora.
- O servidor não distingue sono de queda de energia: os dois caem sem fechar. Depois de 30 minutos sem voltar, os dois viram fora.
- Mostrar a situação nas telas de máquinas fica para uma issue própria, com desenho.
