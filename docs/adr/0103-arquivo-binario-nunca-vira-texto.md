# 0103. A binary file never becomes text

- Status: accepted
- Date: 2026-12-15
- Related: 0074 (delivered image), 0068 (attachments)

## Context

An agent delivered test recordings (`.webm`) and screenshots in a `.zip`. In the conversation, each
file's card showed the first bytes read as text, and the downloaded file came as `text/plain`, with
no name or extension. Two causes: the card read any non-image file as UTF-8 (and the whole file, to
cut 140 characters), and the file route only knew a few types and fell back to text for everything
else.

## Decision

1. **The card only shows text for text files.** It reads the first 4 KB; a known binary format, a
   null byte, too many control characters or invalid UTF-8 turn into the file size instead of the
   beginning.
2. **The type comes from the extension, and when in doubt it is binary.** Video, audio, zip and
   Office documents get the right type; with no known extension, it is text only if the content is
   text, otherwise `application/octet-stream`. HTML and SVG stay as text, so they run nothing.
3. **The downloaded file has a name.** The response carries `content-disposition` with the delivery
   title and the file extension: whatever the browser can show opens in the tab (text, image, video,
   audio, PDF) and the rest downloads.
4. **Video plays in the conversation**, with the title underneath to download.
5. **Old cards** with a summary taken from bytes no longer show the summary; the file itself was
   never changed.

## Consequences

- A large video is served whole in one response, with no range requests: it plays, but skipping to
  the middle depends on the browser having downloaded up to that point.
