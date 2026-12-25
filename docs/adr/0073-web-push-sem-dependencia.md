# 0073. Phone notifications through Web Push, with no new dependency

- Status: accepted
- Date: 2026-12-15
- Task: #478
- Related: [0069](0069-rotina-ao-conectar-um-app.md) (email notifications follow the same rule)

## Context

With QR pairing (#475, #481) the phone enters broto.chat as an installed app. What is missing is
the notification when the app is closed: approval request, mention, failure and delivery. Today
there is only email.

## Decision

**The server sends Web Push straight to the browsers' services, with `node:crypto`, no library.**

- VAPID keys (RFC 8292): a P-256 pair generated the first time and stored in the server state, with
  the private key encrypted by the same cipher as the other secrets. The API only hands out the
  public one (`GET /api/push/chave`). If the master secret changes, a new pair is born and devices
  subscribe again.
- Body encrypted in `aes128gcm` (RFC 8188 and 8291), checked against the RFC's appendix A vector.
- One subscription per device, tied to the person (`push_inscricoes`, deleted along with the
  account). The same endpoint passes to whoever subscribed last. `POST` and
  `DELETE /api/push/inscricoes`.
- **The endpoint comes from the client**, so only https is valid, with no port and no user, on a
  known push service (FCM, Mozilla, Apple, Windows). It never becomes a request to an internal IP;
  sending does not follow redirects and has a 10 s limit. A subscription the service reports dead
  (404, 410) is deleted.
- It falls under the same rule as email (`porEmail`): preference per type, visibility of what the
  notification shows (#698), quiet hours. The notification carries only a title, one line and the
  path; the long text stays in the app.

## Consequences

- No new dependency, no third-party keys: the user's own server notifies their device.
- The screen (allow notifications, list and remove devices) and the `push` handler in `sw.js` are
  missing: they go in a front-end issue, after Duda's design.
- iOS only receives with the app on the home screen; Apple's service requires the VAPID `sub` as
  https.

## Notes

- The notification carries in `url` only a path of Broto itself, and notifications with the same
  `etiqueta` (the notification type) replace each other on the device.
- The VAPID JWT is valid for 12 h. The body goes in a single record, ended by the last-record
  delimiter (0x02) from RFC 8188.
- Ok requests and mentions also carry a `key` (`aprovacoes:<request id>`, `mencoes:<conversation id>`),
  used as the browser notification `tag` with `renotify`: each request keeps its own notice and opens
  its own item in the inbox, and a new mention in a conversation replaces the previous one and rings
  again where the browser allows it. Failures and deliveries still replace each other by type. The
  native app (ADR 0236) keeps grouping by type.
