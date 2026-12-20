# 0079. Troca do segredo mestre (broto segredo trocar)

- Status: aceito
- Data: 2026-12-15
- Tarefa: #473
- Relacionado: [0011](0011-cifra-dos-segredos.md) (cifra), [0016](0016-cofre-de-credenciais.md) (cofre)

## Contexto

Tudo que o servidor guarda cifrado (cofre, tokens e chaves dos workspaces, 2FA das pessoas) usa
uma chave derivada do `BROTO_SECRET`. Se ele vazar, não havia remédio sem perder o cofre: trocar o
valor no ambiente deixava tudo ilegível.

## Decisão

Um comando, `broto-servidor segredo-trocar` (e `broto segredo trocar`), com o servidor parado:

1. **Recusa rodar com o servidor ligado** (responde em `/api/health`), para ninguém gravar com a
   chave velha depois da troca.
2. **Cópia antes**: `copias/pre-troca-segredo-<data>.db` (VACUUM INTO, 600, pasta 700). Ela só abre
   com o segredo antigo: guarde-o até conferir o servidor.
3. **Decifra tudo com o segredo atual antes de gravar.** Um valor que não abre quer dizer segredo
   errado: o comando para sem mudar nada.
4. **Recifra** `cofre.valor`, `segredos.valor` e `pessoas.totp` numa transação só e, **dentro dela,
   relê e confere** que cada valor abre com o novo e dá o mesmo conteúdo. Falhou, volta tudo (ROLLBACK).
5. **Guarda o segredo novo.** Gerado aleatoriamente (ou vindo de `BROTO_SECRET_NOVO`). Se o segredo
   atual vem do ambiente, exige `--ambiente ARQUIVO` (na VPS, `/etc/broto-chat.env`) e reescreve só
   a linha `BROTO_SECRET=`; senão grava `DATA_DIR/segredo` (600). Antes de trocar, o novo fica em
   `segredo.novo` (600) para não se perder se a gravação final falhar; some ao terminar. Cada
   arquivo com segredo é gravado num `.tmp` (600) e renomeado por cima, e o `.tmp` nunca fica para
   trás.

**Nunca imprime segredo**: o terminal e os erros só têm contagens e caminhos (testado).

**Antes de mexer no banco** o comando confere que o arquivo de ambiente pode ser reescrito (todas as
linhas `BROTO_SECRET=`, com `export`, espaços ou aspas, são trocadas; modo e dono se mantêm) e pega o
banco com `BEGIN IMMEDIATE` (espera curta): se outro processo estiver gravando, para com "Nada foi
trocado". Com `--ambiente`, a porta do servidor ligado vem do `PORT=` do arquivo. Não há arquivo de
trava que o servidor segure: pare o servidor antes (o comando avisa se achar um ligado, mas não é
garantia; a trava do banco só pega escrita em andamento).

## Fora do alcance

O app de computador guarda o segredo no chaveiro do sistema e tem o próprio fluxo; este comando
vale para a VPS, o Docker e a instalação de terminal. O token das máquinas do app de computador
(cifrado pelo Electron) não passa por aqui. Sessões e tokens de acesso não derivam do
`BROTO_SECRET` e não mudam.

## Consequências

- Um segredo vazado tem remédio sem perder o cofre. Depois da troca, rode o comando de novo se
  suspeitar que o segredo novo também vazou.
- A cópia `pre-troca` e as cópias noturnas continuam abertas com o segredo antigo. Se a troca foi
  por vazamento, depois de conferir o servidor apague essas cópias (ou recifre) e descarte o segredo
  antigo. O comando lembra no fim.
- `BROTO_SECRET_NOVO` pelo ambiente fica visível aos processos do mesmo usuário e no histórico do
  shell; sem ele, o segredo é gerado e nunca passa pelo terminal. Ler de arquivo (`--novo-de`) fica
  para uma issue futura.
- Atualizar o ambiente do serviço e religar o servidor segue manual (o comando diz isso ao fim).
