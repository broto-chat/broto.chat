# 0063. Link previews in messages, fetched by the server and without an image

- Status: accepted
- Date: 2026-12-14
- Related: 0062 (git with the team's GitHub); network protection is the agents' one (#527)

## Context

Agents reply with links all the time: a PR, a customer page, a document. In the conversation, the
link showed up as a truncated address. To know what it was about, you had to open it.

## Decision

1. **The Broto server fetches the page,** at `GET /api/w/:ws/previa?url=`. Only workspace members
   can ask, and the person's browser does not talk to the linked site until they click.
2. **The fetch uses the agents' network protection (`buscaSegura`).** It checks every redirect hop
   and refuses the internal network, with no exceptions. It also refuses:
   - Broto's own port;
   - an address with a user and password;
   - a scheme other than http or https.
3. **It reads little:**
   - only `text/html`;
   - up to 512 KB, stopping at the end of the `<head>`;
   - a 5 s timeout.
   From the `<head>` it takes the title (Open Graph, then `<title>`), the description and the site
   name (or the host). Without a title, there is no preview.
4. **No image.** The `og:image` would be downloaded by each person's browser from the outside
   site, which reveals who read and when. It would also depend on loosening the page's image
   policy. The card shows text only: site, title and up to two lines of description.
5. **One preview per message:** the first link outside code. These are left out:
   - a link to Broto itself;
   - a system message.
6. **Cache:**
   - on the server, 6 h for a found preview, 15 min for a failure, up to 500 addresses, and
     identical simultaneous requests become a single fetch;
   - in the browser, one per address while the page is open.

## Consequences

- A page that only builds its title with JavaScript has no preview: the server does not run
  scripts.
- The linked site sees the Broto server, not the person, and only when someone opens a conversation
  with the link. Nothing is fetched when the message arrives.
- On a server with no internet access, the link stays just a link.
