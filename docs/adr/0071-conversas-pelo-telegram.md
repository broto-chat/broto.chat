# 0071. Conversations through Telegram

- Status: accepted
- Date: 2026-12-15
- Related: 0057 (integrations), personal tokens

## Context

Away from the computer, people want to ask an agent for something and get the reply in the
messaging app they already use. The web app on the phone works, but it has to be open, and a local
Broto or one on a VPS without a domain cannot send notifications to the phone.

## Decision

1. **One bot per workspace, the team's own.**
   - Whoever looks after the workspace (`workspace.ajustes`) creates the bot in @BotFather and
     pastes the token in Settings › Apps › Integrations.
   - The server checks the token with `getMe` and stores it encrypted among the workspace's
     secrets. The token never comes back to the screen.
   - Connecting and removing the bot goes into the audit trail.
2. **Long polling, no public address.** The server reads the bot with `getUpdates` (up to 25 s per
   request), so it works on a local Broto and on a VPS without a domain. It only needs to reach
   `api.telegram.org`. On startup, the stored bots are read again.
3. **Each person links their own chat, through a link.**
   - "Connect my Telegram" generates a `t.me/<bot>?start=<code>`, single-use and valid for 15
     minutes, for an agent they can talk to.
   - On tapping Start, the chat is linked to the person, to the agent and to their direct
     conversation with it.
   - Linking the same chat again replaces the link.
   - A chat nobody linked gets only the way to link it.
   - Only private chats count. Messages and buttons coming from a group or channel are ignored,
     with no reply: there anyone can write or press on behalf of whoever linked.
4. **Through the same routes and permissions as the app.**
   - Linking creates a personal token called "Telegram" for the person, stored encrypted.
   - What they write in the chat goes into `POST /conversas/:id/mensagens` with that token. The
     same rules apply as for someone writing in the app: talking to the agent, archived
     conversation and the rest.
   - The token shows up in their account and can be revoked. Revoking or turning off the chat cuts
     the link right away.
5. **What comes back to the chat:**
   - the agent's replies in that conversation (outside threads), in chunks that fit in Telegram;
   - the approval requests from their runs, with Approve and Decline, which decide through the
     approvals route with the same token (`onde: telegram`);
   - irreversible requests, key or password requests (`cofre_pedir`), questions (`perguntar`) and
     on-screen help have no button: they go with the link to decide on broto.chat. Telegram only
     accepts link buttons with https; without https, the address goes in the text.

## Consequences

- Everything is recorded in the direct conversation in the app. Telegram is just one more door to
  it.
- Telegram sees the text of the conversations that pass through it.
- Telegram groups, files and voice are left for later.
- A server with no internet access cannot connect the bot: the token is refused when checked.
