# 0083. Arquivos na máquina do agente e pasta compartilhada

- Status: aceito
- Data: 2026-12-15

## Contexto

Com uma máquina, os comandos do agente rodavam nela, mas `listar_arquivos`, `ler_arquivo`,
`ver_imagem`, `escrever_arquivo` e `entregar` usavam a pasta dele no servidor. O agente escrevia
um arquivo e o `npm test` seguinte não o via; clonava um projeto e não conseguia ler o README
pela ferramenta. Os anexos da conversa também ficavam só no servidor.

Além disso, cada agente clonava os mesmos repositórios e baixava os mesmos dados na própria pasta.

## Decisão

1. **As ferramentas de arquivo trabalham onde o agente trabalha.** Com máquina, vão por uma ordem
   nova do protocolo, `arquivo` (`listar`, `ler`, `escrever`, `existe`), com o conteúdo em
   base64 até 10 MB e o mesmo limite de caminho dos dois lados (nunca fora da pasta do agente).
   Sem máquina, nada muda.
2. **Ler cai no servidor** quando o arquivo não está na máquina: um anexo que não chegou, um
   arquivo de antes da máquina.
3. **Anexos vão também para a máquina** antes do turno, em `recebidos/`, quando ela está ligada e
   o arquivo tem até 10 MB. Já existindo lá, não vão de novo.
4. **`entregar` traz o arquivo da máquina** para a pasta do agente no servidor, de onde a entrega
   é baixada.
5. **Pasta compartilhada**: `compartilhada/` na pasta de cada agente aponta para uma pasta comum,
   uma por computador (`<raiz>/compartilhada` na máquina) ou, sem máquina, uma por time no
   servidor (`<dados>/compartilhadas/<time>`). Um nome `compartilhada` que já existe na pasta do
   agente fica como está. O prompt diz para procurar lá antes de clonar ou baixar algo grande,
   pôr lá o que os outros vão usar e nunca pôr senhas, chaves, `.env` ou logins.

## Consequências

- Escrever, rodar e ler acontecem no mesmo lugar; o que o agente faz pelo terminal aparece para
  as ferramentas de arquivo e vice-versa.
- Arquivos acima de 10 MB não passam pelas ferramentas (o terminal continua lendo).
- Na compartilhada, um agente lê e muda o trabalho dos outros, por escolha: é para isso que ela
  existe. As pastas próprias continuam separadas pelas ferramentas; pelo terminal, numa mesma
  máquina, já não eram.
- Num sistema sem link simbólico (ou sem permissão para criá-lo), o agente segue sem a pasta
  compartilhada.
