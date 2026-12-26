# 0241. Accounts connect again after the company login provider changes

- Status: proposed
- Date: 2026-12-26
- Completes: 0046

## Context

0046 ties each account to the identity that signs in to it. When the team moves to another provider,
that tie has to be made again, and nobody may be locked out on the way: a certificate rotation changes
the provider, the team may require the company login, and accounts created by it have no password
anyone knows.

## Decision

- The provider is the protocol plus issuer and client (OIDC) or entry point and certificate (SAML).
  When a configured provider is replaced, every account of the workspace stops being opened by email.
  The secret, the domains and the other login settings do not count.
- An account also is not opened by email while its link points to a provider other than the current one.
  An account provisioned by SCIM that never signed in, after the last replacement, opens on first sign-in.
- While the team requires the company login, the password works only for who has a link to a provider
  that is no longer the current one, and the sign-in screen offers it only to them. It stops working
  once they connect again.
- Connecting again needs a session of the account, so it needs the password. The email confirmed by the
  new provider is not proof.
- Who has no password creates one with "Forgot password". Without email delivery, whoever runs the
  server does it with `broto-servidor password-reset <email>`: the new password goes to a file readable
  only by the server user, never to the output, and the sessions of the account end.
- No workspace permission creates or sees a password, so the recovery gives no way into another account.

## Consequences

- Rotating a SAML certificate, or changing the OIDC client, asks everyone to connect again.
- Going back to the previous provider still opens the accounts connected to it.
- A sign-in attempt can tell that an email has an account waiting to connect again.
- The button to connect is a follow-up in the web app. Until then the password keeps working for them.
- Whoever replaces the provider can still ask a signed-in person to connect to it. The person has to
  choose to, and the screen should show which provider it is.
