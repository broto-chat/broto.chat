# 0058. Versão nova do servidor: aviso na tela, botão Atualizar e madrugada

- Status: aceito
- Data: 2026-12-14
- Relacionados: 0020 (app para Mac), 0024 (app de computador), 0043 (assinatura do Mac)

## Contexto

O app de computador já se atualizava de madrugada, mas só avisava da versão nova dentro da tela
"Este computador". Numa VPS, atualizar era rodar `instalar.sh --atualizar` pelo SSH: ninguém ficava
sabendo que havia versão nova, e quem não usa terminal não atualizava.

O servidor roda como o usuário `broto`, com `NoNewPrivileges` e `/opt` só de leitura. Ele não pode
trocar o próprio programa, e não deve: dar root ao processo que fala com a internet seria pior.

## Decisão

1. **O servidor procura** a release mais nova no GitHub de 6 em 6 horas, só quando sabe como foi
   instalado (`BROTO_INSTALACAO=vps` ou `docker`). No app de computador, em desenvolvimento e nos
   testes a variável não existe e nada é procurado. A release vale se a versão for maior, e na VPS
   só se tiver o pacote do servidor e o `SHA256SUMS`.
2. **Quem vê e atualiza** é o dono do primeiro workspace do servidor. Com cadastro aberto, quem cria
   outro workspace depois não mexe no servidor.
3. **A tela.**
   - Uma faixa no alto: "O servidor tem a versão X", com Atualizar agora e Depois. "Depois" esconde
     só aquela versão.
   - Configurações › Servidor: versão atual, a nova com as notas, Atualizar agora, Procurar agora e
     "Atualizar sozinho de madrugada" (ligado por padrão).
   - No Docker não há botão: a tela mostra o comando.
   - No app de computador a mesma faixa mostra a versão nova do app, e o app dá um aviso do sistema
     uma vez por versão. Ele passa a procurar de 6 em 6 horas, com a automática ligada ou não.
4. **O gatilho.** O botão, ou a madrugada (entre 4h e 5h, sem agente trabalhando), escreve
   `atualizar.pedido` na pasta de dados. Uma unidade `.path` do systemd vê o arquivo e roda
   `/usr/local/sbin/broto-chat-atualiza` como root.
5. **O atualizador não lê o pedido.**
   - Ele só confere que o arquivo existe e o apaga.
   - Depois roda o `instalar.sh --atualizar` de sempre: baixa a mais nova, confere o SHA-256, troca
     e volta para a anterior se a nova não ligar.
   - Um servidor invadido não escolhe versão nem passa argumento para o root.
   - O resultado (`atualizar.resultado`) e o log nascem numa pasta do root e vão para a pasta de
     dados com `mv`, que não segue link.
6. **Depois do pedido.**
   - A página confere a versão a cada 3 segundos e recarrega quando ela muda.
   - Se não deu certo, a tela mostra a frase do instalador e diz que a anterior continua no ar.
   - A madrugada não tenta de novo uma versão que falhou; o botão tenta.
7. **Servidores já instalados** ganham o atualizador na próxima vez que rodarem `--atualizar`. Até
   lá, a tela mostra o comando no lugar do botão.

## Consequências

- Na VPS, atualizar vira um clique, ou nada: a versão entra de madrugada.
- O root continua fora do alcance do servidor. O único caminho entre os dois é um arquivo cuja
  existência dispara a mesma atualização que a pessoa rodaria pelo SSH.
- O atualizador busca o `instalar.sh` da `main`, como o comando documentado. Uma mudança no
  instalador vale para as atualizações seguintes sem precisar de release.
- "Madrugada" é o relógio do servidor; VPS costuma estar em UTC.

## Complemento (#463): cópia antes, volta com o banco e `--sem-atualizar`

- Antes de trocar o programa, o `--atualizar` guarda uma cópia do banco em
  `/var/lib/broto-chat/broto.db.antes-da-atualizacao`, feita com o programa de antes (o novo pode
  migrar o banco). Se a cópia falhar, nada é trocado.
- Se a versão nova não responde no `/api/health` em 60 s, volta o programa e também o banco dessa
  cópia. O banco da versão nova fica em `broto.db.quebrado`, para análise.
- `--sem-atualizar` não instala o atualizador e desliga o de quem já tinha: a versão só muda com
  `--atualizar` rodado à mão. O botão da tela deixa de ter efeito nesse servidor.

## Nota: detalhes do pedido no servidor

- O servidor escreve o pedido ao lado (`atualizar.pedido.tmp`) e renomeia, para o atualizador nunca
  ver o arquivo pela metade.
- Um pedido sem resultado em 20 minutos conta como não atendido (o atualizador não rodou), e um
  pedido largado mais velho que isso é apagado quando o servidor liga.
- O resultado só fecha o pedido se for de depois dele. A versão que já está rodando deixa de ser
  novidade.
- A procura roda a cada 15 minutos e só vai ao GitHub de 6 em 6 horas. No canal beta a lista vem da
  mais nova para a mais velha: a primeira versão válida que não é nova encerra a busca.
