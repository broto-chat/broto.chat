export const en = {
  'barra.chaveUsada': 'Key already used with another request',
  'barra.indisponivel': 'Command not available here',
  'barra.falhou': 'That did not work. Try again',
  'barra.precisaOk': 'Needs the approval card',
  'barra.desc.ir': 'Opens a screen or conversation',
  'barra.desc.nova conversa': 'Starts a new conversation',
  'barra.desc.pausar': 'Pauses the run in progress',
  'barra.desc.continuar': 'Resumes the paused run',
  'barra.desc.assumir': 'Takes control of the machine',
  'hardware.aviso':
    'This model needs about {preciso} GB and the machine has {ram} GB. It may be slow or freeze.',
  'conta.semConta': 'No AI account ({provedor}) connected. Connect one in Settings › AI and usage.',
  'conta.desconectada':
    'The AI account ({provedor}) is disconnected. Reconnect it in Settings › AI and usage.',
  'conta.loginExpirado':
    'The login of the AI account ({provedor}) expired. Sign in again in Settings › AI and usage.',
  'conta.creditoEsgotado':
    'The credit of the AI account ({provedor}) ran out. Add credit or switch the account in Settings › AI and usage.',
  'conta.limiteVolta': 'The usage limit of the AI account ({provedor}) ran out. Back {quando}.',
  'conta.limiteEspere':
    'The usage limit of the AI account ({provedor}) ran out. Wait a bit or switch the account.',
  'conta.pedidoGrande':
    'The request became too large for {provedor}: some connected app brings too many tools. In Apps, remove tool groups from the app address or the access of agents that do not use it.',
  'conta.contextoEstourado':
    'The {provedor} context filled up and does not empty: something read or returned by a tool is too large. Repeating the same way overflows again; ask in smaller parts or start a new conversation.',
  'conta.falha':
    '{provedor} could not finish. Try again; if it repeats, the reason is in Settings › Workspace › Error report.',
} as const
