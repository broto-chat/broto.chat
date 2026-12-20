# 0050. Retratos da pasta do agente com um git sombra

- Status: proposto
- Data: 2026-12-13
- Tarefa: #713. Primeira parte: o módulo da máquina. A ligação com a execução, a ordem "voltar arquivos" e a API da tela vêm depois.

## Contexto

O "quase tudo volta" do produto cobre só a gestão. O que o agente faz nos arquivos da própria pasta
(`apps/maquina`, `pasta()`) não tem volta: um `rm`, um script que sobrescreve ou uma instalação
ficam como estão. Mudanças feitas por comandos de shell são justamente as que ferramentas de
arquivo não enxergam.

## Decisão

1. **Retrato antes da primeira ação que escreve**, com um git sombra: o repositório fica fora da
   pasta (`<raiz>/retratos/<agente>.git`, permissão 0700), então as ferramentas do agente não o
   alcançam e comandos de shell também entram no retrato. Sem dependência nova (usa o `git` da
   máquina).
2. **Cada retrato é um commit sem pai** em `refs/retratos/<id>`. Guardar só os últimos 20 por agente
   (padrão) é apagar a ref e rodar `gc`.
3. **Fora do retrato:** `.navegador`, `node_modules`, arquivos acima de 20 MB (padrão). Pasta acima de
   500 MB (padrão): a execução segue sem ponto de volta e o motivo vai para o registro.
4. **Voltar** tira antes um retrato do estado atual (dá para voltar o voltar) e restaura só o que
   mudou. Recusa: execução rodando na pasta, id que não existe, caminho com `..`, pai que é link
   simbólico e link simbólico ou submódulo dentro do retrato. O que está no lugar (link, hardlink,
   pasta) sai antes de escrever: escrever por cima seguiria o link ou mexeria no mesmo inode de um
   arquivo de fora da pasta.
5. **Apagar retratos** do agente remove o repositório inteiro (some também o que tinha segredo).
6. O conteúdo dos retratos nunca vai a log.

## O que fica fora

- A ligação com a execução (guardar o id do retrato), a ordem da máquina, a API da tela e o botão
  de desligar por agente.
- Retrato de pasta com mais de 500 MB: sem ponto de volta, de propósito.

## Custo

Medido numa pasta de 100 MB com 5 mil arquivos: o primeiro retrato leva alguns segundos, os
seguintes cerca de 150 ms (git só relê o que mudou). Se o primeiro atrasar a primeira ação de forma
perceptível, tirar o primeiro retrato em segundo plano quando o agente é criado.

## Limites conhecidos

- Um `.gitattributes` dentro da pasta pode alterar o conteúdo restaurado (integridade, não escape).
- Dois retratos ao mesmo tempo no mesmo agente dividem o índice; falta um trinco por agente.
- O nome do agente é limpo para formar o nome do repositório, então nomes como `a.b` e `ab` podem colidir.
