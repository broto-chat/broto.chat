# 0074. Web search and web images in the reply

- Status: accepted
- Date: 2026-12-15

## Context

Agents opened a page by address (`abrir_pagina`) or through the browser, but had no way to search.
For "what is the price of X today" or "what changed in version 5", the agent had to guess an
address or open the browser on a machine, which is slow and not every agent has one. There was also
no way to show the image it was talking about: an image in Markdown does not show, and nothing from
the web can be loaded directly by the person's browser.

## Decision

1. **`buscar_na_web({ consulta, quantos })`**, in the Internet group (`web`, read by default).
   - It returns up to 10 results, each with title, address and snippet, and says which engine
     answered.
   - The result is outside content (`deFora`): it goes in the envelope and does not count as an
     instruction.
2. **Engines, the first to answer:**
   - **Brave**, with the team's key (`BRAVE_API_KEY`);
   - **SearXNG**, the team's own (`SEARXNG_URL`, with the JSON format on). Its host is the only
     exception to the internal network, because the admin is the one who set the address;
   - **DuckDuckGo in HTML**, which needs no key. This way search works right after installation.

   An engine that fails passes the turn to the next. The keys live in AI and usage, among the
   workspace's encrypted secrets.
3. **The same network protection as `abrir_pagina`** (`buscaSegura`): internal network closed,
   every redirect checked and the agent's allowed-sites list respected. An agent with a list gets
   the refusal saying the engine's site is not on it.
4. **`mostrar_imagens({ imagens: [{ url, titulo }] })`:**
   - it takes up to 6 images at a time and up to 10 per run;
   - each image must be https, up to 8 MB and PNG, JPEG, WebP or GIF by its bytes (not SVG,
     because it can carry script);
   - the image is copied to `imagens-da-web/` in the agent's folder and delivered in the reply as a
     delivery named after the site, so it sits in the library like the other deliveries;
   - what fails comes back with the reason, and the agent passes it along as a link.
5. **A delivered image shows.** In the conversation, a PNG, JPEG, WebP or GIF delivery becomes the
   image itself, with title and source below, and no longer a file card. The file is served with
   the right type and `nosniff`. The person's browser never loads anything from an outside address.

## Consequences

- The query leaves the server for the chosen engine. DuckDuckGo may limit heavy searchers; for
  volume, the team adds a Brave key or its own SearXNG.
- The shown image is a copy: it stays there if the site takes it down, and it counts toward the
  agent's folder space.
