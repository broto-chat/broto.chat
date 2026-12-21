# 0091. Correção vira regra: a pessoa decide, o agente transforma em checagem

- Status: aceito
- Data: 2026-12-15
- Relacionados: 0087 (contrato do projeto), 0089 (laço de alta confiança)

## Contexto

Quando a pessoa corrige um agente, a correção ia para a memória dele, em texto. Texto não é
reproduzível: outro agente não sabe, o mesmo agente esquece ou usa a nota para se justificar. E o
agente tende a transformar qualquer correção pequena em regra permanente. O que escala é a
correção virar uma checagem que roda sempre, mas só quando vale para sempre.

## Decisão

1. **Ferramenta `adicionar_regra`** (grupo comandos): grava uma regra no `broto.json` do
   repositório, com padrão, arquivos e a mensagem de como corrigir. Sem contrato, o projeto ganha
   um. Os casos que já existem entram na catraca, e o agente recebe quantos são e onde. Regra
   inválida não grava nada. A gravação vai pelos comandos do agente, na máquina dele quando tiver.
2. **A pessoa escolhe o que vira regra**: na conversa direta com um agente que roda comandos, cada
   mensagem dela tem o botão "Virar regra do projeto". Ele manda ao agente o pedido com a correção
   citada: usar `adicionar_regra`, corrigir os casos que der, mandar no PR e, se não der para
   conferir com um padrão, propor uma mudança no código que torne o erro impossível.
3. **A memória não é o lugar de regra de código**: a descrição de `memorizar` manda a correção de
   código conferível para `adicionar_regra`, e o prompt de quem roda comandos diz o mesmo.

## Consequências

- A regra nova aparece no PR (broto.json e catraca), e a revisão decide se ela fica.
- Correção que pede julgamento continua em texto (instruções, habilidade) ou vira mudança de API.

## Atualização: o número de regras no painel de operação (21/12/2026, #749)

O laço saudável faz o contrato crescer: cada correção repetida vira regra. Por isso o número de
regras virou métrica. O evento `contrato.verificado` (do autor e do verificador) leva
`regrasNoContrato`, o tamanho de `regras` no contrato conferido. O painel de operação mostra, por
projeto, junto com as verificações dos últimos 30 dias, quantas regras o contrato tem na verificação
mais recente, quanto isso mudou desde a primeira verificação da janela e uma série com o último
valor de cada dia (`evolucaoDasRegras` em `packages/tipos/src/operacao.ts`). A conta é das
verificações de qualquer ramo: uma regra nova aparece quando o agente confere o PR que a cria, antes
de juntar. Verificações antigas, sem o campo, ficam fora da série.
