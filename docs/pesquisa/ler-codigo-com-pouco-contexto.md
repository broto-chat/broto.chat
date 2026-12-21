# Como outros projetos leem código gastando pouco contexto

Pesquisa de 17/12/2026, base do ADR 0160. Lido no código de cada projeto, na versão do dia.

## OpenCode (agente de código)

- Busca no conteúdo com ripgrep: até 100 resultados, linha cortada em 2.000 caracteres, 30 s de limite, aviso de corte que pede um caminho ou padrão mais exato.
- Busca por nome (glob) e leitura com `offset` e `limit`: até 2.000 linhas ou 50 KiB por leitura; a descrição manda usar grep para achar o trecho em arquivo grande.
- Saída grande vai para um arquivo; o modelo recebe o final e o caminho.
- Um subagente só de leitura (`explore`) faz a pesquisa espalhada e devolve só a conclusão.
- Code Mode: um script chama as ferramentas, e os resultados do meio não entram no contexto.
- Compactação em segundo plano perto do limite, guardando caminhos, símbolos e erros exatos.
- Sem grafo, índice, embeddings ou LSP.

## OpenBot (gerenciador de agentes)

- Não tem ferramenta própria de código: entrega o trabalho a CLIs de código (Codex, Claude Code, OpenCode, Pi, Gemini). Até endpoint próprio roda por baixo de uma delas.
- Economiza no que ele mesmo põe no contexto: 11 ferramentas fixas e o resto atrás de `tool_search` (palavra-chave local) e `tool_call`; a busca forte já traz o esquema, para poupar um passo.
- Instruções em camadas (fixas primeiro, por causa do cache), orientação detalhada só quando a ferramenta é buscada.
- Uma checagem no CI mede em bytes as instruções, as ferramentas e o catálogo, e falha quando crescem.
- Desliga das CLIs as skills e ferramentas que não servem dentro dele (cerca de 1.050 tokens por requisição no Codex) e mede com turnos reais.
- Compacta antes de o cache do prompt expirar em conversas grandes.

## Outro chat de equipe com agentes

- Com CLI de código, a leitura fica com a CLI, com teto de contexto por agente (200K no automático para Claude Code e Codex) e a configuração do projeto desligada.
- Com cérebro por API: `search_files` (como grep, com glob, regex, contexto, 50 resultados, pula ocultos, `node_modules`, binários e arquivos com cara de segredo), `read_file` (cortado em 40 mil caracteres, sem trecho) e `list_files`.
- Tem embeddings (pgvector) para mensagens, memória, issues e arquivos do workspace, mas não para código, por decisão escrita: o conteúdo é código e endereços, e indexar custaria mais do que economiza.
- Ferramentas sob demanda: um núcleo fixo, um juiz escolhe os grupos de cada execução, o resto atrás de `find_tools` (BM25 local) e `use_tool`. Partiu de uma medição: 105 ferramentas, cerca de 48 mil tokens de base por passo.
- Contexto sob demanda (wiki e memória com limite de caracteres), compactação com resumo e `save_how_to` para o agente não redescobrir o que já resolveu.

## O que os três têm em comum

Nenhum monta grafo do código. A economia vem de buscar e ler com limite e paginação, de delegar a pesquisa (subagente ou CLI) e de manter pequeno e estável o que o próprio app põe no contexto.
