# 0136. Time sem atrito na mesma máquina: vagas para o que pesa, espera em vez de falha e um incidente só

Data: 16/12/2026 · Estado: aceito

## Contexto

O time que cuida do próprio broto.chat trabalhou um dia inteiro no broto.chat local (16/12/2026): 14 agentes no Claude Code, uma conta de IA e uma máquina só, o Mac de quem hospeda ("Este servidor"). Em duas horas e meia, 372 execuções e nenhuma das 50 tarefas terminou.

- Até 51 comandos por minuto na mesma máquina: dez agentes clonando, instalando, montando o app e rodando a suíte de 1.800 testes ao mesmo tempo. O disco encheu e a máquina caiu 44 vezes. Todo trabalho longo morria no meio e recomeçava.
- Às 09:21, as 14 tarefas importadas começaram no mesmo segundo, cada uma com um trabalho em segundo plano.
- Às 11:22, o limite da conta acabou para os 14. Cada retorno marcado continuou disparando e falhando: 39 mensagens de erro iguais.
- Com a máquina fora, cada agente marcava retorno, voltava, falhava e escrevia "continua parado". Sete agentes pediram a mesma coisa à pessoa, cada um do seu jeito.
- O `git stash` é um só para todas as cópias do repositório: o trabalho de dois agentes se trocou.
- Quatro agentes escolheram o ADR 0123 ao mesmo tempo, e quatro investigaram as mesmas falhas de teste que só aconteciam no Mac (o caminho com espaço virava `%20`).
- `bun install | tail` terminava com o código do `tail`: o agente lia "código 0" de uma instalação que nem rodou.

## Decisão

- **Vagas para o que pesa.** Instalar, montar, testar e clonar (`ehPesado`) ocupam uma de duas vagas por máquina (`FreioDeCarga`). O comando espera a vaga até 5 minutos e, se ela não abrir, volta sem rodar dizendo quem está usando a máquina. O processo em segundo plano pesado ocupa a vaga até terminar: a vigia do processo, o `processo_parar` ou 45 minutos a soltam.
- **Disco conferido antes.** O comando pesado começa por um `df` e para com o código 75, e com a dica de como liberar espaço, quando sobram menos de 3 GB.
- **Pipefail.** Os comandos rodam com `set -o pipefail` no Linux e no Mac (no servidor, na máquina e nos processos). No Windows o comando vai como veio.
- **Ferramenta do time instalada uma vez.** `compartilhada/.ferramentas/bin` entra no PATH no servidor e na máquina, e o prompt manda olhar ali antes de instalar o bun ou o gh de novo.
- **Esperar em vez de falhar** (`adiaSePreciso`, antes de qualquer chamada de IA):
  - conta de IA no limite com hora de volta: a execução volta à fila para essa hora; quem pediu lê um aviso só, e retorno ou colega esperam calados;
  - trabalho automático (retorno, tarefa sem pessoa, segundo plano) com a máquina fora: espera calado e confere de novo a cada 2 minutos; a pessoa que pergunta continua sendo respondida;
  - no máximo 2 trabalhos em segundo plano por workspace ao mesmo tempo; os outros entram aos poucos.
- **Um incidente só.** O prompt diz que máquina fora, GitHub recusando ou conta no limite é um incidente só: sem retorno para conferir, sem "continua parado", e só o agente principal fala com a pessoa. Os outros o avisam uma vez, com o erro exato.
- **Tarefa que chegou sozinha** confere a triagem mais recente do PM antes de começar.
- **`git stash` barrado** no `rodar_comando` e no `processo_iniciar` para guardar e tirar da gaveta comum. Listar, mostrar e aplicar por SHA continuam. No lugar, um commit provisório no próprio ramo.
- **Número de ADR reservado.** `reservar_adr` lê docs/adr na main e nos PRs abertos e as reservas dos colegas (evento `adr.reservado`, 7 dias), e devolve o próximo livre. Um teste barra número repetido em docs/adr e ADR fora da tabela do README.
- **Falhas conhecidas num lugar só.** Antes de investigar uma falha de teste, o agente lê `compartilhada/falhas-conhecidas.md` e anota ali o que confirmar na main.
- **Caminho com espaço.** `URL.pathname` dá lugar a `fileURLToPath`, e a regra `caminho-de-url-decodificado` do contrato barra a volta.

## Consequências

- Na máquina cheia, o agente espera a vez em vez de derrubar a máquina. Com mais de 2 trabalhos pesados por vez, o time fica mais lento numa máquina só; o certo para um time grande é uma máquina por grupo de agentes, ou uma VPS.
- Uma vaga presa por processo que sumiu sem aviso só se solta em 45 minutos.
- A espera pela conta ou pela máquina não gasta chamada de IA. Uma execução que aguarda a máquina confere de novo a cada 2 minutos, sem prazo.
- Este ADR corrige o número do ADR anterior, que saiu como 0131 junto com o dos ícones e virou o 0135.

## Atualização: a espera de 5 minutos no código (21/12/2026)

A espera pela vaga continua de 5 minutos. Os dois que pedem vaga, o `rodaNoAgente` (`ferramentas/comum.ts`, usado pelo `rodar_comando`) e o `processo_iniciar` (`ferramentas/processos.ts`), passam `maxMs: 5 * 60_000`, e a mensagem de volta diz "a vaga não abriu em 5 minutos". Os 10 minutos que aparecem em `FreioDeCarga.espera` são só o valor quando ninguém diz o limite, e hoje ninguém deixa de dizer.
