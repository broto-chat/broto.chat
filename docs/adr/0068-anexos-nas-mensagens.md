# 0068. Attachments in messages: the file goes to the agent's folder

- Status: accepted
- Date: 2026-12-15

## Context

The person had no way to send a file to an agent: an error screenshot, a customer spreadsheet, a
contract PDF. All that was left was pasting the content into the text or putting the file on the
machine by other means.

## Decision

1. **The file uploads first and goes in the message by id:**
   - `POST /conversas/:id/anexos` takes the raw body, only `application/octet-stream`. Another site
     does not send that type without a preflight.
   - The name goes in `x-nome`, cleaned (no folder or control characters, up to 120 characters).
   - Up to 10 MB per file, the server's body limit.
   - The file lives in `DATA_DIR/anexos/<workspace>/<id>`, with permission 600, and the `anexos`
     table stores name, type, size, who sent it and in which conversation.
   - A message carries up to 10 ids. Each attachment goes in a single message, from the person who
     sent it and in the same conversation.
2. **A message with only an attachment is valid.** It gets one `anexo` part per file.
3. **Download:** `GET /anexos/:id`, only for those who take part in the conversation.
   - PNG, JPEG, WebP and GIF open on screen.
   - The rest goes as `application/octet-stream` with `attachment`, so the browser never
     interprets an uploaded HTML.
   - The response always carries `nosniff` and CSP `sandbox`.
4. **The agent receives it in its folder:**
   - before each run, the conversation's (or thread's) attachments are copied to
     `recebidos/<6 of the id>-<name>`;
   - the request and the history get the line `[Anexos na sua pasta: …]`, with type and size;
   - it reads them with the file tools it already has.
5. **Image, the agent sees it:** the new tool `ver_imagem` (PNG, JPEG, WebP or GIF, up to 5 MB)
   returns the image in the result. The tool result now carries the image type (`imagemTipo`),
   which used to always be PNG, and the providers use that type.
6. **On screen:**
   - the field's + gets "Attach files", and pasting or dropping files in the field also attaches;
   - files upload right away and appear above the field, with name and size, and each can be
     removed before sending;
   - in the message, the image shows and the rest becomes a card that downloads.

## Consequences

- An attachment that was never sent, and an attachment from a deleted conversation, stay on disk.
  Cleanup is left for later.
- The copy in the agent's folder is per agent: in a channel, each called agent has its own.
- The local provider (Ollama) and Claude Code receive the attachment line, but not the image
  through `ver_imagem`.
