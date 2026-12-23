export const ajustesClaude = {
  'settings.claude.title': 'Connect to Claude',
  'settings.claude.hint':
    'Claude joins broto.chat as you: it talks to your agents, reads the conversations and decides approvals and proposals. It can only do what you can.',
  'settings.claude.address.title': 'Connector address',
  'settings.claude.address.hint': 'An address only yours, with a key inside. Treat it like a password.',
  'settings.claude.address.generate': 'Generate the address',
  'settings.claude.copied': 'Copied',
  'settings.claude.copy': 'Copy',
  'settings.claude.address.once': 'Shown only once. If you lose it, generate another.',
  'settings.claude.localOnly':
    'This address ({publico}) only opens here. claude.ai runs in the cloud and cannot reach it.',
  'settings.claude.localFixApp':
    'In This computer › Server here, choose "Over the internet (Tailscale Funnel)" and generate the address again.',
  'settings.claude.localFixWeb':
    'Put broto.chat on an https address (Tailscale Funnel or a domain) and generate again.',
  'settings.claude.localCli': 'With Claude Code on this same computer, it works as is.',
  'settings.claude.where.title': 'Where to paste',
  'settings.claude.where.app': 'claude.ai or the Claude app:',
  'settings.claude.where.appSteps':
    'Settings › Connectors › Add custom connector. Name it broto.chat and paste the address.',
  'settings.claude.where.cli': 'Claude Code, in the terminal:',
  'settings.claude.where.cliWait': 'the command shows up after you generate the address.',
  'settings.claude.where.ask': 'Ask Claude something like',
  'settings.claude.where.askExample': '"see how my team is doing on broto.chat and test Seiva"',
  'settings.claude.revoke':
    'To cut off access, delete the "Claude" token under Your account › Tokens for the CLI and scripts. The conversations it sends appear as yours.',
} as const
