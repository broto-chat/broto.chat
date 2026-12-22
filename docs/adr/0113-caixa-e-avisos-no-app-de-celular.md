# 0113. Inbox and notifications in the mobile app

Date: 2026-12-16 · Status: accepted

## Context

The mobile app (ADR 0112) already signs in and chats. The main reason to carry Broto in your pocket is to quickly decide what an agent asks for and to know when something needs you, even with the app closed. In the browser that is Web Push (ADR 0073); in the native app, iPhone and Android only deliver notifications through their own services (APNs and FCM).

## Decision

- Inbox tab in the app: what needs you on top, with Deny and Approve right there, and the news below. A request that cannot be undone (the server marks `irreversivel`) is approved by holding until the bar fills, with vibration; the time held goes to the server, which checks the minimum. A question and a request from someone else's conversation open the conversation instead of deciding in the list. The decision goes with `onde: 'celular'`.
- Notifications: the app asks for permission, gets the device token from Expo and sends it to `POST /api/push/app` (and `DELETE` on sign-out). The token is kept in the same table as the Web Push subscriptions, with the `expo:` prefix in place of the endpoint, with no new migration.
- Delivery uses the Expo push service, which relays to APNs and FCM. The same thing goes as in Web Push: the title and first line of the notice, and the path to open. A token that the service says no longer exists is deleted; with no network, no token is deleted and the next notice tries again.
- The rule for who receives is the same as for email and Web Push (preferences, silence, who sees what). The approval request notice now leads to the Inbox.
- Tapping the notice opens the conversation or the Inbox in the app.

## Consequences

- The title and first line of the notice pass through the Expo service, as they already pass through Google's or Apple's in Web Push.
- Without the EAS project linked to the app (`eas init`), the development build has no token and stays without notifications.
- An agent reply in a direct conversation still does not notify (only mention, request, failure and delivery, as on the web); this is left for later, with its own preference.
