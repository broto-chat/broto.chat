# 0198. Zeladoria cutuca uma vez e depois pergunta

Data: 21/12/2026 · Estado: aceito (segue as ADRs 0169 e 0193)

## Contexto

A zeladoria manda um recado ao dono de uma tarefa parada e, se nada mudar em um dia, leva a pergunta a uma pessoa (ADR 0169). No banco local, as mesmas tarefas foram cutucadas 14 vezes em três dias e meio, uma a cada seis horas, e a pergunta nunca chegou a ninguém. Foram de 20 a 30 cutucadas por dia, metade falhando, e cada uma que terminava custava perto de 480 mil tokens de entrada.

A causa: a execução aberta pelo próprio recado faz a tarefa parecer viva. Sem problema à vista, o achado era resolvido; seis horas depois a tarefa parecia parada de novo, um achado novo nascia e o recado saía outra vez. O prazo de um dia nunca era alcançado.

## Decisão

- Um achado de tarefa parada já cutucado não se resolve só porque a tarefa voltou a mexer. Ele segue esperando enquanto a tarefa estiver em andamento e não arquivada.
- Ele se resolve quando a tarefa sai de "fazendo" (feita, revisão, a fazer) ou é arquivada.
- Passado o prazo, se a tarefa estiver parada de novo, a pergunta vai para a pessoa, como a ADR 0169 já previa.

## Consequências

- Cada tarefa parada recebe um recado por vez e, se não andar, vira pergunta para uma pessoa, em vez de um recado a cada seis horas.
- Um agente que retoma a tarefa e trabalha nela por mais de um dia sem fechar recebe a pergunta mesmo assim. É o que queremos: depois de um recado, quem decide é uma pessoa.
