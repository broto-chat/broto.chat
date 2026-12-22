# 0040. Hosted bridge: the phone reaches the Mac's Broto without installing anything

- Status: proposed (security review applied; awaiting Enrick's OK)
- Date: 2026-12-11
- Origin: issue #494. Complements ADR 0024 (reach through Tailscale), the QR pairing in #481 and the
  pricing model of ADR 0034 (#303).

## Context

The desktop app runs the server only on 127.0.0.1 (ADR 0024). Enrick's decision on 12/11: the phone
reaches the Mac's Broto through **both** paths:

1. **Tailscale** (ADR 0024): for those who already use it and accept installing the app on the phone.
2. **Hosted bridge** (this ADR): for those who do not want to install anything beyond opening a page.

The product promises "never more than the person" and "secrets never go through the model". The bridge is a
machine in the middle of the path, outside the person's Mac. So the design starts from one rule: **the relay can never
read a conversation, a secret, a token or the answer to an approval.** It only forwards encrypted bytes.

There is a limit that encryption does not solve and that this ADR accepts in writing: on a web page, **whoever serves the
page code controls the code, on every load** (section 4). So the bridge's defense does not
depend only on encryption: it also depends on proof of the person's presence on each approval (section 3.4) and on a
narrow scope (section 3.3). Whoever wants a strong guarantee uses Tailscale or a native app.

## Proposed decision

### 1. How the two ends connect

- **Mac to relay, outbound only.** The Mac's server opens a secure WebSocket (`wss`) to the relay and keeps it.
  No port is opened at home, not even on the router. If it drops, it reconnects with growing backoff (1 s up to 60 s,
  with random jitter).
- **The Mac's identity at the relay.** On activation the Mac generates an **Ed25519** key pair just to talk to the
  relay and registers the public half, together with the plan account. The relay returns a random 128-bit
  **room identifier**. On each connection the Mac signs a challenge with **domain separation**: fixed prefix
  `broto-ponte-sala-v1`, the relay's nonce and the room id.
- **Separate keys.** The relay's Ed25519 and the Noise static X25519 (section 3) are **distinct** pairs.
  Both private keys stay in the Mac's vault (Keychain), never on disk in the clear, never on the relay.
- **Phone to relay.** The phone opens the PWA (installable page, no app store) and connects to the room. Before
  joining the room, the phone proves to the relay that it holds a **device token**, issued by the Mac at
  pairing and revocable. The room id alone is not enough: without the token, the relay does not say whether the Mac is online and
  does not spend the room's limit.
- **The relay stores no conversation.** There is no message queue or content storage. If one side is
  offline, the frame is dropped and the other side is told the peer is offline.

### 2. QR pairing (#481)

1. In Settings › Devices, on the Mac, the person asks to "Pair phone". The Mac shows a QR with: the PWA
   address, room identifier, **the Mac's static X25519 public key** and a 128-bit **pairing secret**,
   single-use, valid for 5 minutes.
2. The phone reads the QR with the native camera, opens the PWA, generates its own X25519 pair as a **non-exportable
   key** (WebCrypto, in IndexedDB) and starts the handshake.
3. **The QR secret burns on the first handshake attempt**, successful or not. There is at most
   **one pending pairing per QR**: if a second handshake arrives for the same QR, the Mac aborts both
   and warns "Someone else tried to use this QR".
4. The Mac and the phone show the same **6-digit confirmation code, derived from the final handshake
   hash** (the Noise `h`), never drawn and sent. So whoever saw the QR and paired earlier generates a
   different code from the real phone. The screen says: "Pair 'Ana's iPhone' (name given by the
   device)? Code: 482 193". **The person confirms on the Mac.** Without this confirmation the device does not get in.
5. On confirmation, still inside the encrypted channel:
   - the phone registers a **passkey** (WebAuthn, user verification required) and the Mac stores its
     public key (section 3.4);
   - the Mac generates a **psk of its own for this device**, which replaces the QR secret on later connections. On the
     Mac it stays in the vault; on the phone, in IndexedDB, **and it cannot be non-exportable** (WebCrypto does not store
     a raw secret that way). Recorded as a limit;
   - the Mac issues the **device token** for the relay (section 1);
   - the phone sends the Web Push subscription (section 7).
6. The Mac records the paired device: X25519 public key, passkey key, name, date and scope.

### 3. End-to-end encryption and what the device can do

#### 3.1 Protocol

- **A single protocol, fixed in the code on both sides, with no negotiation:**
  `Noise_IKpsk2_25519_ChaChaPoly_BLAKE2s`. It applies to pairing (psk = QR secret) and to later
  connections (psk = the device's). There is no fallback to `Noise_IK` or list of accepted protocols, which avoids a
  downgrade attack. A message with another protocol name is refused.
- **No application data in message 1.** In IK, the payload of the first message has no forward secrecy
  against compromise of the Mac's static key nor the protection of psk2. Data only flows after the end of the
  handshake.
- **Forward secrecy:** ephemeral keys per session; leaking a key today does not open yesterday's conversation.
- **Anti-replay:** each frame has the Noise counter (nonce); a repeated or out-of-order frame is
  dropped.
- **Recorded limit:** WebCrypto does X25519 with a non-exportable key, but ChaChaPoly and BLAKE2s run
  in JS, so the session keys live in the page's memory.

#### 3.2 What the relay sees

Room identifier, the IPs of each side, times, size and rhythm of the frames. Frames are padded
to multiples of 256 bytes to hide the exact size. **It does not see:** conversation text, agent names,
secrets, server tokens, the decision on an approval, or the content of notifications.

#### 3.3 Device scope, checked on the Mac

- The Mac decrypts and hands the request to the local API as a **device session** (`escopo:
  celular`). The scope is checked **on the server**, against a closed list of allowed routes, and never by the
  PWA. No new data routes.
- **Allowed at first:** read conversations, send messages, view and decide approvals (with section 3.4).
- **Fully out at first:** the vault (not even listing items), running commands, changing permissions,
  inviting people. Whoever wants more grants it per device, on the Mac, and it goes in the trail.
- Mandatory denial tests for the vault, commands, permissions and invitations in a device session
  (step 3, together with #311).
- **Sending a message moves agents with autonomy**: what the agent does afterwards follows the usual
  autonomy rules, as if the person had written it on the Mac.
- The device session **dies together with the Noise session** and on revocation. There is no server token
  that can be reused outside the encrypted channel.

#### 3.4 The person's presence on each approval

- **Each approval decision coming from the phone carries a WebAuthn assertion** from the pairing passkey,
  with `challenge = hash(approval id, decision, nonce given by the Mac)` and user verification (Face ID,
  fingerprint or system PIN). The Mac refuses a decision without a valid assertion.
- This prevents a tampered PWA from approving silently or in bulk: each approval asks for the person. It does not
  solve a deceptive screen (the PWA showing "Refuse" and asking for the assertion for "Allow"); that is why the
  system text at the moment of the biometric and the narrow scope still apply.
- An irreversible action coming from the phone also follows the web rules (method and hold time, #372).
- The PWA also asks for the passkey to open, in place of "system biometrics", which a page cannot reach.

### 4. Threat model

| Threat | Response |
| --- | --- |
| A curious or breached relay reads the traffic | It only sees encrypted bytes and metadata (section 3.2). |
| A breached relay connects a fake phone | The Mac only accepts keys paired and confirmed by it. Without the device's private key and the psk, Noise fails. |
| A breached relay alters or replays frames | The AEAD rejects tampering; the counter rejects replay. |
| Whoever serves the PWA swaps the code | **Main risk, on every load, which encryption does not eliminate.** The browser fetches the service worker straight from the origin and installs the new version if the bytes change; the old service worker cannot block it, and on iOS storage can be evicted. So whoever serves the PWA is trusted for the code, always. Responses: the PWA lives on **its own origin, separate from the relay** (another domain, another deploy credential), and breaching the relay is not enough; published hashes and a reproducible build give **transparency**, not a guarantee; the **WebAuthn assertion per approval** (3.4) prevents approving without the person; the **narrow scope** (3.3) limits the rest. Whoever wants a strong guarantee uses Tailscale or a native app. |
| QR photographed | Single use, burns on the first attempt, one pending pairing per QR, code derived from the handshake and confirmation on the Mac. |
| Room id leaked | Without a device token the relay does not connect the phone to the room nor say whether the Mac is online. |
| Lost phone | Revocation (section 6) cuts it at once; opening the PWA and approving ask for the passkey. |
| Mac exposed by an open port | There is no open port; outbound only. |
| Denial of service on the relay | Limit on connections and rate per room and per IP. Broto keeps working locally and through Tailscale. |
| Metadata leak | Acknowledged and limited by the policy in section 6. There is no content. |
| Hijacking of the bridge account | The account only manages plan and room. Without the paired key nobody opens a session with the Mac. |

### 5. Who hosts, cost and limits

- **Who hosts:** broto.chat, in two stateless pieces: the WebSocket **relay** and, on another origin, the
  **PWA files**. Neither touches conversation data. The code of both is open, which allows
  **auditing** and, for those who want, **hosting their own bridge**.
- **Cost (estimate to be measured, not measured):** cost is dominated by idle connections; there is almost no bandwidth
  (text and approvals). A server with 1 to 2 vCPU should sustain thousands of active rooms. The final figure
  depends on measuring memory per connection in a load test in phase 2. **Acceptance target:** infrastructure
  cost below US$ 0.50 per active person per month. To compare in the test: fixed server against
  Workers with Durable Objects and hibernating WebSocket (billed by use).
- **Limits per account (proposed, to review after measuring):** 1 Mac per room, up to 5 paired devices, up to 10
  simultaneous phone connections, fair monthly bandwidth with a warning before cutting off.
- **Link to #303 / ADR 0034:** the **hosted Bridge is what the Personal plan (US$ 9 per month) delivers**.
  If the measured cost lands on target, the margin in 0034 holds. Still free: the local core, the local
  network in server mode, Tailscale and **all of the security**. **Protection is not charged for:** end-to-end
  encryption, the passkey, the trail and revocation apply to anyone who uses the Bridge.
- **Unmeasured assumption:** there is no evidence of willingness to pay for the Bridge (see "Demand and assumptions" in 0034).

### 6. Trail, metadata and revocation

- **Trail** (on the Mac, no content): `ponte.ativada`, `ponte.aparelho_pareado`, `ponte.aparelho_recusado`,
  `ponte.pareamento_abortado`, `ponte.aparelho_revogado`, `ponte.sessao_aberta` and `ponte.sessao_encerrada`
  (device, time, IP seen by the relay). A decided approval already carries `onde: 'celular'` and now also carries the
  device id.
- **Relay metadata policy:** IP only in memory, for rate limiting, **never in a log on disk**; aggregated
  counters **without IP**, for at most 30 days; relay logs with a truncated room id. The IP the
  Mac writes to its own trail stays only on the Mac.
- **Revoke:** in Settings › Devices, "Remove this device". The Mac deletes the public key, the passkey, the
  psk and the device token and drops the session at once; the next handshake fails. It can also be
  revoked from the phone ("Sign out of this device") and, if the Mac is unreachable, through the bridge account, which
  **cuts the room** (availability only: to come back, the Mac reactivates and pairs again). Leaving the Bridge deletes the
  room, registered keys and counters, on the relay and on the Mac.
- **Rotation:** the phone renews the static key and the psk every 90 days, with a session open and confirmed
  by the Mac.

### 7. When the bridge goes down

- **State and data stay on the Mac**; the relay stores nothing that can be lost.
- Mac: keeps working fully, locally and through Tailscale. It reconnects by itself when the relay is back and shows
  "Bridge down" in Settings › Devices.
- Phone: shows "Could not reach your Mac" and tries again. Frames in flight are lost; the typed message stays
  as a draft in the PWA and **is only sent after reconnecting**, never silently.
- **Approvals do not disappear or approve themselves.** A pending request stays pending on the Mac until the person
  decides or it expires. There is no automatic approval for lack of connection.
- **Notifications:** the Web Push subscription goes to the Mac at pairing (section 2), and the **Mac sends the push
  straight to the browser's service**, always with generic text ("a request is waiting"), encrypted as the
  Web Push standard requires. The subscription and the VAPID keys stay in the Mac's vault. The relay does not take part. On
  iPhone, PWA push requires the page added to the Home Screen (check the minimum iOS version during
  implementation).
- A contingency server in another region is optional and only comes in if usage justifies it.

### 8. Discarded alternatives

- **Cloudflare Tunnel.** Traffic is decrypted at Cloudflare's edge (it terminates TLS), so a third party
  sees conversation and cookies in the clear. It breaks "never more than the person". It also requires an account and domain there, and
  exposes the server's login screen to the internet. Sources: [Cloudflare Docs](https://developers.cloudflare.com/tunnel/),
  [Cloudflare Tunnel and TLS: What Cloudflare Can See](https://pluggie.io/blog/cloudflare-tunnel-tls-privacy).
- **ngrok.** Same class: the service terminates TLS on its domain, the public URL exposes the whole server and
  continuous use is a third-party plan, with pricing and rules outside our control. It does not deliver end-to-end encryption
  between phone and Mac without building what section 3 already builds. (I did not check ngrok's current price.)
- **Tailscale Funnel.** TLS terminates on the Mac itself, which is good for secrecy, but it publishes the server on the
  open internet (login and API within anyone's reach, with the session as the only barrier), asks the person to
  install and configure Tailscale with an account, and has bandwidth and port limits set by it (to check
  in the current docs before deciding). Whoever wants Tailscale already has path 1, which keeps the server private.
  Funnel stays as an advanced option, not as the bridge.
- **Open router port, DDNS or a VPS with a reverse SSH tunnel.** They require networking knowledge, open the home
  to the internet and do not solve the PWA or pairing.
- **Direct WebRTC (P2P), with the relay only for signaling.** It is the natural evolution. It stays as a **future
  optimization**: it adds complexity (NAT, TURN, traffic when P2P fails) and the encrypted relay already covers the case.
- **"The service worker pins the version and the Mac approves each update".** It was in the first version of this ADR and
  was dropped: the browser updates the service worker straight from the origin, so the old service worker does not block a new
  version. The defense became the separate origin, the passkey per approval and the narrow scope.

## Implementation steps

Each step becomes an issue after Enrick's OK. Steps 1 to 4 and 8 require security review by @dev6.

1. **Protocol and library.** Noise handshake with a fixed name, frames, counter, padding and confirmation
   code derived from `h`. Tests with the **official Noise vectors**, tampering, replay and
   **protocol name downgrade** (shared package, no network).
2. **Relay.** Stateless service: room, Mac authentication by Ed25519 with domain separation, device
   token, limits, aggregated metrics without IP. Load test and cost measurement (target in section 5).
3. **Mac side.** Outbound client with reconnection, paired devices, psk per device, scope by route list
   with denial tests, verification of the WebAuthn assertion per approval, trail, revocation.
4. **Phone PWA** (goes through @designer first), on its own origin: QR reader, confirmation code,
   **passkey registration and assertion per approval**, "Mac offline" and "Bridge down" states, draft.
   Reproducible build and published hashes.
5. **QR pairing** (#481) wired to this protocol, with burn on the first attempt and one pending pairing
   per QR.
6. **Push** from the Mac straight to the browser's service, with generic text and keys in the vault.
7. **Plan and billing** (#303): enable the Bridge on the Personal plan and the account limits.
8. **Security review and penetration test of the relay and the PWA** before opening to the public, including the
   scenario "whoever serves the PWA swaps the `sw.js`", to prove that the passkey blocks silent approval.

## Consequences

- The phone reaches the Mac without its own network, without an open port and without an app, and the relay reads nothing.
- **Whoever serves the PWA is trusted for the code, on every load.** This does not go away with encryption or with a
  service worker. It is limited by the origin separate from the relay, by the passkey on each approval and by the narrow
  scope. Whoever wants a strong guarantee uses Tailscale or a native app.
- We start operating two services online (relay and PWA): availability, abuse, cost. In exchange, they have no
  customer data to leak.
- If Enrick changes the decision (for example, Tailscale only), the Mac loses nothing: the bridge is one more path.

## Security review (@dev6, 12/11)

Points raised and where they ended up:

1. The service worker does not pin the version: sections 4, 8 and Consequences rewritten; PWA on its own origin.
2. Biometrics in the PWA: passkey at pairing and WebAuthn assertion per approval (3.4).
3. Noise: a single fixed protocol with no negotiation, psk per device, no data in message 1, QR burns on the first
   attempt, distinct Ed25519 and X25519 with domain separation, JS limit recorded (sections 1, 2 and 3.1).
4. 6-digit confirmation code derived from `h`, one pending pairing per QR, name marked as given by the
   device (section 2).
5. Scope by route list on the server, vault fully out, denial tests, session dies with
   Noise (3.3).
6. Metadata policy and device token on the relay (sections 1 and 6); push with keys in the vault (section 7).
7. Steps 1, 4 and 8 expanded.
