# 0060. O agente entrega na conversa o que o navegador baixou

- Status: aceito
- Data: 2026-12-14
- Relacionados: 0059 (máquina do time e ajuda na tela)

## Contexto

Um agente clicou em "baixar XLSX" num painel e disse que não conseguia trazer o arquivo para a
conversa. O download existia, mas ficava na máquina, na pasta de downloads do Chrome do agente.
`entregar` só enxerga a pasta do agente no servidor, e as duas pastas não são a mesma quando a
máquina é outra.

## Decisão

1. **Onde o Chrome baixa.**
   - Antes de abrir o navegador do agente, a máquina grava nas preferências do perfil dele que os
     downloads vão para `<pasta do agente>/Downloads`, sem perguntar onde salvar.
   - As outras preferências ficam como estão. A janela de "salvar como" obrigaria o agente a achar
     o botão na tela.
2. **Duas ordens novas para a máquina.**
   - `baixados` lista os arquivos terminados, do mais novo ao mais velho, no máximo 50.
   - `baixado` devolve um arquivo pelo nome exato, em base64, até 10 MB. É o que passa inteiro pelo
     canal da máquina, que aceita até 16 MB.
   - Nome com caminho, arquivo escondido, download pela metade (`.crdownload`, `.part`) e pasta são
     recusados.
   - No computador da pessoa (app de computador), o navegador baixa na pasta dela: as duas ordens
     recusam, e o agente pede o arquivo à pessoa.
3. **Duas ferramentas da máquina, no grupo `computador`, nível ler.**
   - `navegador_baixados` lista nome, tamanho e há quanto tempo.
   - `entregar_baixado` grava o arquivo em `baixados/` na pasta do agente no servidor, com o nome
     limpo de barras e pontos do começo, e cria a entrega. O cartão aparece na conversa como o de
     `entregar`.
   - Quem tem só o computador entrega o que baixou, sem precisar do acesso a arquivos.
4. As instruções do agente com máquina citam as duas ferramentas e pedem para tentar antes de dizer
   que não consegue trazer um download.

## Consequências

- Um relatório baixado num painel chega à pessoa na mesma conversa.
- Arquivos acima de 10 MB ainda não passam. Mandar em partes fica para quando aparecer um caso real.

## Notas

- O HOME do agente na máquina é a pasta dele. Além de `.crdownload` e `.part`, `.download` e `.tmp`
  também contam como download pela metade.
