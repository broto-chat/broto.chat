# 0141. Configurações sem armadilhas: acesso seguro por padrão, a regra de leitura na tela e a cópia do servidor pela tela

Data: 17/12/2026 · Estado: aceito

## Contexto

Uma revisão das configurações achou lugares em que a tela dizia uma coisa e o servidor fazia outra: o acesso "Ler" num servidor MCP próprio não dava ferramenta nenhuma (só conta como leitura o que alguém marcou, e a tela não tinha onde marcar); desmarcar o último agente de uma chave do cofre liberava a chave para todos; toda conexão nova dava escrita a todos os agentes; a saúde da VPS acusava "nenhuma cópia" mesmo com a cópia da noite rodando, e as ações dela não faziam nada; controles pareciam mudar para quem não podia.

## Decisão

1. **A regra de leitura dos apps é uma só**, em `@broto/tipos` (`appOficial`, `valeLeitura`): o motor decide com ela e a tela mostra com ela. Cada ferramenta tem o interruptor "conta como leitura" para quem cuida dos apps; ferramenta que mudou fica marcada até alguém rever.
2. **Conexão nova começa segura:** o agente principal lê e escreve (escrever pede ok); os outros escolhidos só leem.
3. **No cofre, lista vazia é ninguém.** "Todos" é um botão à parte.
4. **A cópia e o disco do servidor saem da tela**, para quem é dono do servidor: copiar agora (na mesma pasta e com o mesmo nome da cópia da noite), ver o que ocupa a pasta de dados e apagar as cópias antigas, deixando as duas mais novas. A cópia da noite registra a última cópia direto no arquivo do banco, sem migrar. A conta do que ocupa não segue atalho (um link para fora da pasta não conta) e para depois de 200 mil entradas, para não travar o servidor numa pasta enorme: aí a tela mostra o número como "pelo menos". Só conta como cópia o arquivo com o nome da cópia da noite (`broto-AAAA-MM-DD_HH-MM-SS.db`, hora UTC), e apagar as antigas nunca apaga a última.
5. **Permissão é a do servidor:** cada tela decide por `permissoes` (não pelo nome do cargo), desliga o controle de quem não pode e diz por quê. As seções com permissão vêm de um mapa só, lido pelo menu, pelo endereço e pela busca; quem chega sem acesso vê "Sem acesso a esta seção".

## Consequências

- Agentes que dependiam da escrita padrão num app novo passam a precisar de alguém abrir o acesso em "Quem usa".
- O QR do celular não aparece quando o endereço do servidor é `localhost`: a tela explica e leva ao alcance.
