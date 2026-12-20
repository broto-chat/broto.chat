# 0101. Habilidades por link do GitHub

- Status: aceito
- Data: 2026-12-15
- Relacionados: 0031 (habilidades), 0099 (trazer e levar o time)

## Contexto

Skills no formato SKILL.md circulam em repositórios do GitHub: um repositório com uma pasta por
skill, ou um SKILL.md solto num projeto. Até aqui o broto só importava um arquivo por vez, baixado à
mão. Quem chega com uma coleção de skills tinha de baixar e subir uma a uma.

## Decisão

1. **Um link basta.** Em Biblioteca › Habilidades, "Do GitHub" aceita o link de um repositório, de
   uma pasta (`/tree/ref/caminho`), de um arquivo (`/blob/...`) ou o endereço cru
   (`raw.githubusercontent.com`). Sem ref, vale a branch principal do repositório.
2. **Prévia antes de criar.** O servidor lista os SKILL.md achados (até 50 por link), lê cada um e
   mostra nome, título e descrição. O que já existe no time vem marcado e não entra; o que não deu
   para ler aparece com o motivo. A pessoa escolhe quais importar.
3. **O servidor só fala com o GitHub.** As chamadas vão a `api.github.com` e
   `raw.githubusercontent.com`, montadas a partir do dono e do repositório que passam por uma regra
   estreita; o link não escolhe o host, não segue redirecionamento e não sai do repositório. Cada
   SKILL.md tem até 60 KB. Só repositórios públicos, sem token.
4. **Fica registrado de onde veio.** A importação entra no histórico com a fonte e os nomes.

## Consequências

- Sem token, o GitHub limita as consultas (a prévia gasta duas por link); quando isso acontece, a
  mensagem pede para tentar depois. Um 403 ou 429 no meio da leitura encerra a importação com o que
  já foi lido: o resto falharia igual e cada tentativa gastaria mais da cota de quem pediu.
- Scripts e anexos de uma skill continuam de fora: o broto guarda o texto que o agente segue.
