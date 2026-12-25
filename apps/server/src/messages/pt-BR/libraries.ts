export const libraries: Record<string, string> = {
  'the file is larger than {max} KB': 'o arquivo passa de {max} KB',
  'the voice engine answered {status}': 'o motor de voz respondeu {status}',
  'Too many sign-ins in progress. Finish one or wait a few minutes.':
    'Já há entradas demais em andamento. Termine uma ou espere alguns minutos.',
  'Codex did not show the sign-in code. Check that `codex` is installed on this server.':
    'O Codex não mostrou o código de entrada. Confira se o `codex` está instalado neste servidor.',
  'The ChatGPT sign-in did not finish. Start again.': 'A entrada no ChatGPT não terminou. Comece de novo.',
  'Codex did not confirm the sign-in. Start again.': 'O Codex não confirmou a entrada. Comece de novo.',
  'The sign-in expired. Start again.': 'A entrada venceu. Comece de novo.',
  'The connection expired. Try again.': 'A ligação expirou. Tente de novo.',
  'Google answered {status} when exchanging the code.': 'O Google respondeu {status} ao trocar o código.',
  'Google did not send the refresh key. Try again.': 'O Google não mandou a chave de renovar. Tente de novo.',
  'No permission to read the calendar. Connect again and check the calendar box.':
    'Sem permissão para ler a agenda. Ligue de novo e marque a agenda.',
  'Google answered {status}.': 'O Google respondeu {status}.',
  'Google did not send the access.': 'O Google não mandou o acesso.',
  'The calendar answered {status}.': 'A agenda respondeu {status}.',
  'Claude Code did not show the sign-in address. Check that `claude` is installed on this server.':
    'O Claude Code não mostrou o endereço de entrada. Confira se o `claude` está instalado neste servidor.',
  'Claude Code stopped before the code. Start again.': 'O Claude Code parou antes do código. Comece de novo.',
  'That sign-in is not waiting for a code. Start again.':
    'Essa entrada não está esperando código. Comece de novo.',
  'That code does not look like the one on the Anthropic page. Copy the whole code.':
    'Esse código não parece o da página da Anthropic. Copie o código inteiro.',
  'Claude Code did not finish signing in on time. Start again.':
    'O Claude Code não terminou a entrada a tempo. Comece de novo.',
  'npm is missing on this server, so Codex cannot be installed.':
    'Falta o npm neste servidor para instalar o Codex.',
  'Codex did not install: {reason}': 'O Codex não instalou: {reason}',
  'This server does not update from the button. Run the command on the server.':
    'Este servidor não atualiza pelo botão. Rode o comando no servidor.',
  'There is no new version to install.': 'Não há versão nova para instalar.',
  'the issuer answered {status} on discovery': 'o emissor respondeu {status} na descoberta',
  'the issuer discovery has no {field}': 'a descoberta do emissor não traz {field}',
  'the issuer keys answered {status}': 'as chaves do emissor responderam {status}',
  'malformed id_token': 'id_token malformado',
  'signature {algorithm} not accepted (use RS256 or ES256)':
    'assinatura {algorithm} não aceita (use RS256 ou ES256)',
  'id_token key not found at the issuer': 'chave do id_token não encontrada no emissor',
  'id_token signature does not match': 'assinatura do id_token não confere',
  'id_token from another issuer': 'id_token de outro emissor',
  'id_token for another client': 'id_token para outro cliente',
  'expired id_token': 'id_token vencido',
  'id_token nonce does not match': 'nonce do id_token não confere',
  'the provider did not send the email (request the email scope)':
    'o provedor não mandou o e-mail (peça o escopo email)',
  'email not verified at the provider': 'e-mail não verificado no provedor',
  'the provider refused ({status}): {message}': 'o provedor recusou ({status}): {message}',
  'could not open the package: {reason}': 'não deu para abrir o pacote: {reason}',
  'Unknown voice model.': 'Modelo de voz desconhecido.',
  'This server does not run local voice models.': 'Este servidor não roda modelos de voz locais.',
  'the download answered {status}': 'o download respondeu {status}',
  'the download stopped halfway: {reason}': 'o download parou no meio: {reason}',
  'The downloaded file does not match. Try again.': 'O arquivo baixado não confere. Tente de novo.',
  'Wait for the download to finish.': 'Espere o download terminar.',
  'The voice model has not been downloaded yet.': 'O modelo de voz ainda não foi baixado.',
  'This sherpa-onnx binary cannot speak.': 'Este binário do sherpa-onnx não fala.',
  'The spoken voice has not been downloaded yet.': 'A voz falada ainda não foi baixada.',
  "this agent's machine is off": 'a máquina deste agente está desligada',
  'the machine did not respond in time': 'a máquina não respondeu a tempo',
  'the machine shut down in the middle of the work': 'a máquina desligou no meio do trabalho',
  'the work was stopped while waiting for the machine': 'o trabalho parou enquanto esperava a máquina',
  'the broto-maquina image is missing: run "docker build -f apps/machine/Dockerfile -t broto-maquina ." in the project folder':
    'falta a imagem broto-maquina: rode "docker build -f apps/machine/Dockerfile -t broto-maquina ." na pasta do projeto',
  'Docker refused: {reason}': 'o Docker recusou: {reason}',
  'this proposal has already been decided': 'esta proposta já foi decidida',
  'the domain of {email} no longer belongs to this workspace':
    'o domínio de {email} não é mais deste workspace',
  '{email} is not from a domain of this workspace': '{email} não é de um domínio deste workspace',
  'the domain {domain} has not been proven by this workspace yet':
    'o domínio {domain} ainda não foi provado por este workspace',
  'Ask whoever manages the workspace for an invitation.': 'Peça um convite a quem cuida do workspace.',
  'You are no longer on this team. Ask whoever manages it for a new invitation.':
    'Você não faz mais parte deste time. Peça um convite novo a quem cuida dele.',
  'You are not in this workspace.': 'Você não está neste workspace.',
  'the provider confirmed {providerEmail}, but your account is {accountEmail}':
    'o provedor confirmou {providerEmail}, mas a sua conta é {accountEmail}',
  'the provider did not say who you are': 'o provedor não mandou quem é você',
  'Ask from the broto screen.': 'Peça pela tela do broto.',
  'Sign in with your password before turning on SSO.': 'Entre com sua senha antes de ligar o SSO.',
  'SSO through SAML is not turned on.': 'SSO por SAML não está ligado.',
  'Could not reach the provider: {reason}': 'Não deu para falar com o provedor: {reason}',
  'the provider did not send the response': 'o provedor não mandou a resposta',
  'response without a user': 'resposta sem usuário',
  'the sign-in did not start in this browser. Start again from the sign-in screen':
    'o login não começou neste navegador. Comece de novo pela tela de entrar',
  'the request to connect expired': 'o pedido para ligar expirou',
  'Could not sign in: {reason}': 'Não deu para entrar: {reason}',
  'SSO is not turned on.': 'SSO não está ligado.',
  'The sign-in expired. Try again.': 'O login expirou. Tente de novo.',
  'the provider answered {status} when exchanging the code':
    'o provedor respondeu {status} ao trocar o código',
  'the provider did not send the id_token': 'o provedor não mandou o id_token',
  'The sign-in has not finished yet.': 'A entrada ainda não terminou.',
  'The sign-in failed.': 'A entrada falhou.',
  'Google no longer accepts the connection. Connect again.':
    'O Google não aceitou mais a ligação. Ligue de novo.',
  'The calendar refused access. Connect again.': 'A agenda recusou o acesso. Ligue de novo.',
  'The connection expired.': 'A ligação expirou.',
  'You did not authorize the calendar.': 'Você não autorizou a agenda.',
  'Google refused the connection.': 'O Google recusou a ligação.',
  'The calendar did not respond just now.': 'A agenda não respondeu agora.',
  'The webhook answered {status}.': 'O webhook respondeu {status}.',
  'Could not reach the webhook.': 'Não consegui falar com o webhook.',
  'That account already exists in broto. Sign in with your password and turn on SSO in the account settings.':
    'Essa conta já existe no broto. Entre com sua senha e ligue o SSO em Ajustes da conta.',
  'Only the workspace that proved your email domain can turn on SSO for your account.':
    'Só o workspace que provou o domínio do seu e-mail pode ligar o SSO na sua conta.',
}
